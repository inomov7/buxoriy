import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const room = req.nextUrl.searchParams.get("room");

    if (!room) {
      const activeRooms = await prisma.videoRoom.findMany({
        where: { endedAt: null },
        include: {
          teacher: { include: { user: true } },
          group: { include: { course: true } },
        },
        orderBy: { startedAt: "desc" },
      });

      return NextResponse.json({
        activeRooms: activeRooms.map((vr) => ({
          id: vr.id,
          room: vr.livekitRoom,
          roomName: vr.group?.name || vr.livekitRoom,
          groupName: vr.group?.name || vr.livekitRoom,
          courseName: vr.group?.course?.name || "Fan darsi",
          teacherName: vr.teacher?.user
            ? `${vr.teacher.user.firstName} ${vr.teacher.user.lastName}`
            : "Ustoz",
          startedAt: vr.startedAt.toISOString(),
        })),
      });
    }

    const decodedRoom = decodeURIComponent(room).trim();

    // Check if there is an active video room in DB (not ended)
    const activeVideoRoom = await prisma.videoRoom.findFirst({
      where: {
        livekitRoom: decodedRoom,
        endedAt: null,
      },
      include: {
        teacher: { include: { user: true } },
        group: { include: { course: true } },
      },
      orderBy: { startedAt: "desc" },
    });

    if (!activeVideoRoom) {
      // Check if there was a recently ended room
      const lastEndedRoom = await prisma.videoRoom.findFirst({
        where: { livekitRoom: decodedRoom },
        include: {
          teacher: { include: { user: true } },
        },
        orderBy: { endedAt: "desc" },
      });

      return NextResponse.json({
        isLive: false,
        room: decodedRoom,
        message: "Ustoz hali efirni boshlamadi",
        teacherName: lastEndedRoom?.teacher?.user
          ? `${lastEndedRoom.teacher.user.firstName} ${lastEndedRoom.teacher.user.lastName}`
          : null,
        lastEndedAt: lastEndedRoom?.endedAt?.toISOString() || null,
      });
    }

    return NextResponse.json({
      isLive: true,
      room: decodedRoom,
      roomName: activeVideoRoom.group?.name || decodedRoom,
      teacherName: `${activeVideoRoom.teacher.user.firstName} ${activeVideoRoom.teacher.user.lastName}`,
      startedAt: activeVideoRoom.startedAt.toISOString(),
      groupName: activeVideoRoom.group?.name,
      courseName: activeVideoRoom.group?.course?.name,
    });
  } catch (error: any) {
    console.error("LiveKit room status error:", error);
    return NextResponse.json(
      { error: "Xona holatini tekshirishda xatolik: " + error.message },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { room, action, groupName } = body;

    if (!room) {
      return NextResponse.json({ error: "Xona nomi (room) ko'rsatilmadi" }, { status: 400 });
    }

    const decodedRoom = decodeURIComponent(room).trim();
    const session = await getSession();

    // Find teacher
    let teacher = null;
    if (session?.userId) {
      teacher = await prisma.teacher.findFirst({
        where: { userId: session.userId },
        include: { user: true },
      });
    }

    if (!teacher) {
      teacher = await prisma.teacher.findFirst({
        include: { user: true },
      });
    }

    if (!teacher) {
      return NextResponse.json({ error: "O'qituvchi profili topilmadi" }, { status: 400 });
    }

    // Find group
    let group = await prisma.group.findFirst({
      where: {
        OR: [
          { name: decodedRoom },
          { id: decodedRoom },
          { name: groupName || decodedRoom },
        ],
      },
    });

    if (!group) {
      group = await prisma.group.findFirst({
        where: { teacherId: teacher.id },
      });
    }

    if (!group) {
      group = await prisma.group.findFirst();
    }

    if (!group) {
      return NextResponse.json({ error: "Guruh topilmadi" }, { status: 400 });
    }

    if (action === "end") {
      // Mark active video room as ended
      const existing = await prisma.videoRoom.findFirst({
        where: {
          livekitRoom: decodedRoom,
          endedAt: null,
        },
        orderBy: { startedAt: "desc" },
      });

      if (existing) {
        const endedAt = new Date();
        const durationMinutes = Math.round(
          (endedAt.getTime() - existing.startedAt.getTime()) / 60000
        );

        await prisma.videoRoom.update({
          where: { id: existing.id },
          data: {
            endedAt,
            duration: Math.max(1, durationMinutes),
          },
        });
      }

      return NextResponse.json({
        success: true,
        isLive: false,
        room: decodedRoom,
        message: "Jonli efir yakunlandi",
      });
    }

    // Default action is "start"
    // Check if already active
    let videoRoom = await prisma.videoRoom.findFirst({
      where: {
        livekitRoom: decodedRoom,
      },
    });

    if (videoRoom) {
      // Restart / update existing
      videoRoom = await prisma.videoRoom.update({
        where: { id: videoRoom.id },
        data: {
          startedAt: new Date(),
          endedAt: null,
          teacherId: teacher.id,
          groupId: group.id,
        },
      });
    } else {
      videoRoom = await prisma.videoRoom.create({
        data: {
          livekitRoom: decodedRoom,
          teacherId: teacher.id,
          groupId: group.id,
          startedAt: new Date(),
          endedAt: null,
        },
      });
    }

    return NextResponse.json({
      success: true,
      isLive: true,
      room: decodedRoom,
      startedAt: videoRoom.startedAt.toISOString(),
      teacherName: `${teacher.user.firstName} ${teacher.user.lastName}`,
    });
  } catch (error: any) {
    console.error("LiveKit room action error:", error);
    return NextResponse.json(
      { error: "Jonli efir holatini o'zgartirishda xatolik: " + error.message },
      { status: 500 }
    );
  }
}
