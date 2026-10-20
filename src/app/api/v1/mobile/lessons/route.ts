import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";
import { closeStaleVideoRooms } from "@/lib/livekit";
import { scheduledOccurrences } from "@/lib/schedule";

export async function GET(req: NextRequest) {
  // Ustozi uzilib qolgan efirlar "jonli" bo'lib ko'rinmasin
  await closeStaleVideoRooms();
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const groupIds = student.groupStudents.map((gs) => gs.groupId);
    if (groupIds.length === 0) {
      return NextResponse.json([]);
    }

    const requestedGroupId = req.nextUrl.searchParams.get("groupId");
    const targetGroupIds = requestedGroupId && groupIds.includes(requestedGroupId)
      ? [requestedGroupId]
      : groupIds;

    const activeVideoRooms = await prisma.videoRoom.findMany({
      where: { groupId: { in: targetGroupIds }, endedAt: null },
      orderBy: { startedAt: "desc" },
    });
    const videoRoomMap = new Map(activeVideoRooms.map((vr) => [vr.groupId, vr.livekitRoom]));

    const lessons = await prisma.lesson.findMany({
      where: { groupId: { in: targetGroupIds } },
      orderBy: { date: "asc" },
      include: {
        teacher: { include: { user: true } },
        group: { include: { course: true } },
      },
    });

    const now = new Date();

    const response = lessons.map((l) => {
      let status: "upcoming" | "live" | "completed" = "upcoming";
      const isToday =
        l.date.getDate() === now.getDate() &&
        l.date.getMonth() === now.getMonth() &&
        l.date.getFullYear() === now.getFullYear();

      const activeRoom = videoRoomMap.get(l.groupId);
      if (activeRoom && isToday) {
        status = "live";
      } else if (l.date < now) {
        status = "completed";
      }

      return {
        id: l.id,
        subject: l.topic || l.group.course.name,
        group_id: l.groupId,
        group_name: l.group.name,
        teacher: {
          id: l.teacher.id,
          first_name: l.teacher.user.firstName,
          last_name: l.teacher.user.lastName,
          avatar_url: l.teacher.user.avatar,
          subject: l.group.course.name,
        },
        date_time: l.date.toISOString(),
        duration_minutes: 90,
        status,
        video_room_id: activeRoom || l.group.name,
      };
    });

    // Jadvaldagi kelgusi darslar (bazada hali Lesson yozuvi bo'lmaganlari)
    const groups = student.groupStudents
      .map((gs) => gs.group)
      .filter((g) => targetGroupIds.includes(g.id));
    const upcoming = groups.flatMap((g) =>
      scheduledOccurrences(g.schedules, now, 14)
        .filter((date) => date.getTime() + 90 * 60_000 > now.getTime())
        .filter((date) => !lessons.some((l) => l.groupId === g.id && Math.abs(l.date.getTime() - date.getTime()) < 3 * 3600_000))
        .map((date) => {
          const isLive = videoRoomMap.has(g.id) && date.getTime() <= now.getTime() + 30 * 60_000;
          return {
            id: `scheduled-${g.id}-${date.getTime()}`,
            subject: g.course.name,
            group_id: g.id,
            group_name: g.name,
            teacher: {
              id: g.teacher.id,
              first_name: g.teacher.user.firstName,
              last_name: g.teacher.user.lastName,
              avatar_url: g.teacher.user.avatar,
              subject: g.course.name,
            },
            date_time: date.toISOString(),
            duration_minutes: 90,
            status: isLive ? "live" : "upcoming",
            video_room_id: videoRoomMap.get(g.id) || g.name,
          };
        })
    );

    const all = [...response, ...upcoming].sort((a, b) => a.date_time.localeCompare(b.date_time));
    return NextResponse.json(all);
  } catch (error: any) {
    console.error("Lessons API error:", error);
    return NextResponse.json({ error: "Darslarni yuklashda xatolik" }, { status: 500 });
  }
}
