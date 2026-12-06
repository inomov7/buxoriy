import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { notifyGroupStudents } from "@/lib/notify";
import { authorize, canAccessGroup, forbidden } from "@/lib/api-auth";
import { closeStaleVideoRooms } from "@/lib/livekit";
import { ensureRecording, stopRecordings } from "@/lib/recording";

export async function GET(req: NextRequest) {
  try {
    await closeStaleVideoRooms();
    const room = req.nextUrl.searchParams.get("room");

    if (!room) {
      // Barcha faol efirlar ro'yxati — faqat xodimlar uchun
      const { session, error } = await authorize(["OWNER", "TEACHER"]);
      if (error) return error;
      const activeRooms = await prisma.videoRoom.findMany({
        where: {
          endedAt: null,
          ...(session.role === "TEACHER" ? { teacher: { userId: session.userId } } : {}),
        },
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
      { error: "Xona holatini tekshirishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;

    const body = await req.json().catch(() => ({}));
    const { room, action, groupName } = body;

    if (!room) {
      return NextResponse.json({ error: "Xona nomi (room) ko'rsatilmadi" }, { status: 400 });
    }

    const decodedRoom = decodeURIComponent(room).trim();

    // Ustoz brauzeridan "efir tirik" signali (har 30 soniyada)
    if (action === "heartbeat") {
      const now = new Date();
      const active = await prisma.videoRoom.findFirst({
        where: { livekitRoom: decodedRoom, endedAt: null },
        orderBy: { startedAt: "desc" },
      });
      if (active) {
        if (!(await canAccessGroup(session, active.groupId))) return forbidden();
        await prisma.videoRoom.update({ where: { id: active.id }, data: { lastSeenAt: now } });
        // Yozuv xona ochilishidan oldin boshlanib xato bergan yoki uzilgan bo'lsa — qayta ulanadi
        void ensureRecording(active);
        return NextResponse.json({ success: true, isLive: true });
      }
      // Kompyuter uxlab qolib, efir signal yo'qligi uchun yopilgan bo'lsa — jimgina qayta ochamiz
      // (o'quvchilarga qayta bildirishnoma yubormasdan)
      const recent = await prisma.videoRoom.findFirst({
        where: { livekitRoom: decodedRoom, endedAt: { gte: new Date(now.getTime() - 15 * 60 * 1000) } },
        orderBy: { endedAt: "desc" },
      });
      if (recent && recent.lastSeenAt && recent.endedAt && recent.endedAt.getTime() === recent.lastSeenAt.getTime()) {
        if (!(await canAccessGroup(session, recent.groupId))) return forbidden();
        await prisma.videoRoom.update({
          where: { id: recent.id },
          data: { endedAt: null, duration: null, lastSeenAt: now },
        });
        void ensureRecording(recent);
        return NextResponse.json({ success: true, isLive: true, resumed: true });
      }
      return NextResponse.json({ success: true, isLive: false });
    }

    if (action === "end") {
      const existing = await prisma.videoRoom.findFirst({
        where: { livekitRoom: decodedRoom, endedAt: null },
        orderBy: { startedAt: "desc" },
      });

      if (existing) {
        if (!(await canAccessGroup(session, existing.groupId))) return forbidden();
        const endedAt = new Date();
        const durationMinutes = Math.round(
          (endedAt.getTime() - existing.startedAt.getTime()) / 60000
        );
        await prisma.videoRoom.update({
          where: { id: existing.id },
          data: { endedAt, duration: Math.max(1, durationMinutes) },
        });
        void stopRecordings(existing.id);
      }

      return NextResponse.json({
        success: true,
        isLive: false,
        room: decodedRoom,
        message: "Jonli efir yakunlandi",
      });
    }

    // Default action is "start"
    const sessionTeacher =
      session.role === "TEACHER"
        ? await prisma.teacher.findUnique({ where: { userId: session.userId } })
        : null;
    if (session.role === "TEACHER" && !sessionTeacher) {
      return NextResponse.json({ error: "O'qituvchi profili topilmadi" }, { status: 400 });
    }

    let group = await prisma.group.findFirst({
      where: {
        OR: [{ name: decodedRoom }, { id: decodedRoom }, { name: groupName || decodedRoom }],
      },
    });

    // Custom xona nomi — o'qituvchining o'z guruhiga bog'lanadi
    if (!group && sessionTeacher) {
      group = await prisma.group.findFirst({ where: { teacherId: sessionTeacher.id } });
    }

    if (!group) {
      return NextResponse.json({ error: "Guruh topilmadi" }, { status: 400 });
    }
    if (!(await canAccessGroup(session, group.id))) return forbidden();

    const teacher = await prisma.teacher.findUnique({
      where: { id: sessionTeacher?.id ?? group.teacherId },
      include: { user: true },
    });
    if (!teacher) {
      return NextResponse.json({ error: "O'qituvchi profili topilmadi" }, { status: 400 });
    }

    let videoRoom = await prisma.videoRoom.findFirst({
      where: { livekitRoom: decodedRoom },
    });

    if (videoRoom) {
      // Boshqa guruhning xonasini egallab olishga yo'l qo'ymaymiz
      if (!(await canAccessGroup(session, videoRoom.groupId))) return forbidden();
      // Efir allaqachon davom etmoqda (sahifa yangilandi yoki ikkinchi oyna) —
      // boshlanish vaqtini buzmaymiz va o'quvchilarga qayta bildirishnoma yubormaymiz
      if (!videoRoom.endedAt) {
        await prisma.videoRoom.update({ where: { id: videoRoom.id }, data: { lastSeenAt: new Date() } });
        void ensureRecording(videoRoom);
        return NextResponse.json({
          success: true,
          isLive: true,
          resumed: true,
          room: decodedRoom,
          startedAt: videoRoom.startedAt.toISOString(),
          teacherName: `${teacher.user.firstName} ${teacher.user.lastName}`,
        });
      }
      videoRoom = await prisma.videoRoom.update({
        where: { id: videoRoom.id },
        data: {
          startedAt: new Date(),
          lastSeenAt: new Date(),
          endedAt: null,
          duration: null,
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
          lastSeenAt: new Date(),
          endedAt: null,
        },
      });
    }

    // Dars avtomatik yoziladi (xotira sozlangan bo'lsa) — o'tkazib yuborganlar keyin ko'radi
    void ensureRecording(videoRoom);

    // O'quvchilarga: "Jonli dars boshlandi"
    void notifyGroupStudents(group.id, {
      type: "VIDEO_LESSON",
      title: "Jonli dars boshlandi 🔴",
      body: `${teacher.user.firstName} ${teacher.user.lastName} "${group.name}" guruhida efirni boshladi. Qo'shiling!`,
      data: { screen: "live", room: decodedRoom },
    }).catch((e) => console.error("Live notify error:", e));

    return NextResponse.json({
      success: true,
      isLive: true,
      room: decodedRoom,
      startedAt: videoRoom.startedAt.toISOString(),
      teacherName: `${teacher.user.firstName} ${teacher.user.lastName}`,
    });
  } catch (error) {
    console.error("LiveKit room action error:", error);
    return NextResponse.json(
      { error: "Jonli efir holatini o'zgartirishda xatolik" },
      { status: 500 }
    );
  }
}
