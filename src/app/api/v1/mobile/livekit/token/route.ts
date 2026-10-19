import { AccessToken } from "livekit-server-sdk";
import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    const defaultGroupRoom = student?.groupStudents?.[0]?.group?.name || "Jonli_Dars";
    const requestedRoom = req.nextUrl.searchParams.get("room") || defaultGroupRoom;
    const force = req.nextUrl.searchParams.get("force") === "true";

    const identity = student
      ? `${student.user.firstName} ${student.user.lastName}`
      : req.nextUrl.searchParams.get("username") || "O'quvchi";

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

    if (!apiKey || !apiSecret || !wsUrl) {
      return NextResponse.json(
        { error: "LiveKit server sozlamalari topilmadi" },
        { status: 500 }
      );
    }

    const studentGroupIds = student?.groupStudents?.map((gs) => gs.groupId) || [];

    // Check if room is actively broadcasting in DB
    const activeVideoRoom = await prisma.videoRoom.findFirst({
      where: {
        endedAt: null,
        OR: [
          { livekitRoom: requestedRoom },
          { group: { name: requestedRoom } },
          { groupId: requestedRoom },
          ...(studentGroupIds.length > 0 ? [{ groupId: { in: studentGroupIds } }] : []),
        ],
      },
      include: {
        teacher: { include: { user: true } },
        group: { include: { course: true } },
      },
      orderBy: { startedAt: "desc" },
    });

    const isLive = Boolean(activeVideoRoom);
    const teacherName = activeVideoRoom?.teacher?.user
      ? `${activeVideoRoom.teacher.user.firstName} ${activeVideoRoom.teacher.user.lastName}`
      : null;
    const roomName = activeVideoRoom?.livekitRoom || requestedRoom;
    const subjectName = activeVideoRoom?.group?.course?.name || null;
    const groupName = activeVideoRoom?.group?.name || null;
    const startedAt = activeVideoRoom?.startedAt?.toISOString() || null;

    let token: string | null = null;
    if (isLive || force) {
      const at = new AccessToken(apiKey, apiSecret, {
        identity,
        name: identity,
        ttl: "4h",
      });

      at.addGrant({
        room: roomName,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      });

      token = await at.toJwt();
    }

    return NextResponse.json({
      token,
      ws_url: wsUrl,
      room: roomName,
      identity,
      is_live: isLive,
      teacher_name: teacherName,
      subject: subjectName,
      group_name: groupName,
      started_at: startedAt,
      message: isLive ? "Jonli efir boshlangan" : "O'qituvchi hali jonli efirni boshlamagan",
    });
  } catch (error: any) {
    console.error("Mobile LiveKit token error:", error);
    return NextResponse.json(
      { error: "LiveKit tokenini yaratishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    const body = await req.json().catch(() => ({}));
    const defaultGroupRoom = student?.groupStudents?.[0]?.group?.name || "Jonli_Dars";
    const requestedRoom = body.room || req.nextUrl.searchParams.get("room") || defaultGroupRoom;
    const force = body.force === true || req.nextUrl.searchParams.get("force") === "true";

    const identity = student
      ? `${student.user.firstName} ${student.user.lastName}`
      : body.username || req.nextUrl.searchParams.get("username") || "O'quvchi";

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

    if (!apiKey || !apiSecret || !wsUrl) {
      return NextResponse.json(
        { error: "LiveKit server sozlamalari topilmadi" },
        { status: 500 }
      );
    }

    const studentGroupIds = student?.groupStudents?.map((gs) => gs.groupId) || [];

    const activeVideoRoom = await prisma.videoRoom.findFirst({
      where: {
        endedAt: null,
        OR: [
          { livekitRoom: requestedRoom },
          { group: { name: requestedRoom } },
          { groupId: requestedRoom },
          ...(studentGroupIds.length > 0 ? [{ groupId: { in: studentGroupIds } }] : []),
        ],
      },
      include: {
        teacher: { include: { user: true } },
        group: { include: { course: true } },
      },
      orderBy: { startedAt: "desc" },
    });

    const isLive = Boolean(activeVideoRoom);
    const teacherName = activeVideoRoom?.teacher?.user
      ? `${activeVideoRoom.teacher.user.firstName} ${activeVideoRoom.teacher.user.lastName}`
      : null;
    const roomName = activeVideoRoom?.livekitRoom || requestedRoom;
    const subjectName = activeVideoRoom?.group?.course?.name || null;
    const groupName = activeVideoRoom?.group?.name || null;
    const startedAt = activeVideoRoom?.startedAt?.toISOString() || null;

    let token: string | null = null;
    if (isLive || force) {
      const at = new AccessToken(apiKey, apiSecret, {
        identity,
        name: identity,
        ttl: "4h",
      });

      at.addGrant({
        room: roomName,
        roomJoin: true,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      });

      token = await at.toJwt();
    }

    return NextResponse.json({
      token,
      ws_url: wsUrl,
      room: roomName,
      identity,
      is_live: isLive,
      teacher_name: teacherName,
      subject: subjectName,
      group_name: groupName,
      started_at: startedAt,
      message: isLive ? "Jonli efir boshlangan" : "O'qituvchi hali jonli efirni boshlamagan",
    });
  } catch (error: any) {
    console.error("Mobile LiveKit token error:", error);
    return NextResponse.json(
      { error: "LiveKit tokenini yaratishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
