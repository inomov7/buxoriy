import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";
import { closeStaleVideoRooms, createLivekitToken, getLivekitConfig } from "@/lib/livekit";

async function handle(req: NextRequest, body: { room?: string; force?: boolean }) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const config = getLivekitConfig();
    if (!config) {
      return NextResponse.json(
        { error: "LiveKit server sozlamalari topilmadi" },
        { status: 500 }
      );
    }

    const studentGroups = student.groupStudents.map((gs) => gs.group);
    const studentGroupIds = studentGroups.map((g) => g.id);
    if (studentGroupIds.length === 0) {
      return NextResponse.json({ error: "Siz hech qaysi guruhga biriktirilmagansiz" }, { status: 403 });
    }

    const requestedRoom =
      body.room || req.nextUrl.searchParams.get("room") || studentGroups[0].name;
    const force = body.force === true || req.nextUrl.searchParams.get("force") === "true";

    await closeStaleVideoRooms();
    // Faqat o'quvchining o'z guruhlaridagi efirlar
    const activeVideoRoom = await prisma.videoRoom.findFirst({
      where: {
        endedAt: null,
        groupId: { in: studentGroupIds },
        OR: [
          { livekitRoom: requestedRoom },
          { group: { name: requestedRoom } },
          { groupId: requestedRoom },
        ],
      },
      include: {
        teacher: { include: { user: true } },
        group: { include: { course: true } },
      },
      orderBy: { startedAt: "desc" },
    });

    // Efir boshlanmagan bo'lsa ham `force` bilan faqat o'z guruhi xonasiga kirishi mumkin
    const ownGroupRoom = studentGroups.find(
      (g) => g.name === requestedRoom || g.id === requestedRoom
    );

    const isLive = Boolean(activeVideoRoom);
    const roomName = activeVideoRoom?.livekitRoom || ownGroupRoom?.name || null;
    const displayName = `${student.user.firstName} ${student.user.lastName}`;
    const identity = `student-${student.id}`;

    let token: string | null = null;
    if (roomName && (isLive || force)) {
      token = await createLivekitToken({ identity, name: displayName, room: roomName });
    }

    return NextResponse.json({
      token,
      ws_url: config.wsUrl,
      room: roomName || requestedRoom,
      identity,
      is_live: isLive,
      teacher_name: activeVideoRoom?.teacher?.user
        ? `${activeVideoRoom.teacher.user.firstName} ${activeVideoRoom.teacher.user.lastName}`
        : null,
      subject: activeVideoRoom?.group?.course?.name || null,
      group_name: activeVideoRoom?.group?.name || null,
      started_at: activeVideoRoom?.startedAt?.toISOString() || null,
      message: isLive ? "Jonli efir boshlangan" : "O'qituvchi hali jonli efirni boshlamagan",
    });
  } catch (error) {
    console.error("Mobile LiveKit token error:", error);
    return NextResponse.json(
      { error: "LiveKit tokenini yaratishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handle(req, {});
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  return handle(req, body);
}
