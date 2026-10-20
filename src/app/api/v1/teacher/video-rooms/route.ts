import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { closeStaleVideoRooms } from "@/lib/livekit";
import { groupScope } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";

export async function GET() {
  // Ustozi uzilib qolgan efirlar "jonli" bo'lib ko'rinmasin
  await closeStaleVideoRooms();
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const videoRooms = await prisma.videoRoom.findMany({
      where: { group: groupScope(session) },
      include: {
        group: {
          include: {
            students: { where: { isActive: true } },
          },
        },
        teacher: {
          include: {
            user: true,
          },
        },
        participants: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = videoRooms.map((vr) => {
      const isLive = !vr.endedAt;
      return {
        id: vr.id,
        title: `${vr.group.name} Jonli Efir Darsi`,
        groupName: vr.livekitRoom,
        status: isLive ? ("LIVE" as const) : ("RECORDED" as const),
        time: vr.startedAt
          ? new Date(vr.startedAt).toLocaleString("uz-UZ", { hour: "2-digit", minute: "2-digit" })
          : "Bugun 18:00",
        duration: isLive ? "Davom etmoqda" : `${vr.duration || 90} daqiqa`,
        participantsCount: vr.participants.length || vr.group.students.length,
      };
    });

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("Video rooms error:", error);
    return NextResponse.json(
      { error: "Video darslarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export { POST } from "@/app/api/v1/livekit/room-status/route";
