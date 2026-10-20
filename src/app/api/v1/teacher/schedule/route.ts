import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { closeStaleVideoRooms } from "@/lib/livekit";
import { groupScope } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";

const DAY_MAP_UZ: Record<string, string> = {
  MONDAY: "Dushanba",
  TUESDAY: "Seshanba",
  WEDNESDAY: "Chorshanba",
  THURSDAY: "Payshanba",
  FRIDAY: "Juma",
  SATURDAY: "Shanba",
  SUNDAY: "Yakshanba",
};

const DAY_INDEX_MAP: Record<number, string> = {
  0: "SUNDAY",
  1: "MONDAY",
  2: "TUESDAY",
  3: "WEDNESDAY",
  4: "THURSDAY",
  5: "FRIDAY",
  6: "SATURDAY",
};

export async function GET() {
  // Ustozi uzilib qolgan efirlar "jonli" bo'lib ko'rinmasin
  await closeStaleVideoRooms();
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const today = new Date();
    const currentDayOfWeek = DAY_INDEX_MAP[today.getDay()];

    const groups = await prisma.group.findMany({
      where: { status: "ACTIVE", ...groupScope(session) },
      include: {
        course: true,
        students: { where: { isActive: true } },
        schedules: true,
      },
      orderBy: { name: "asc" },
    });

    const activeLiveRooms = await prisma.videoRoom.findMany({
      where: { endedAt: null, group: groupScope(session) },
    });
    const activeLiveRoomSet = new Set(activeLiveRooms.map((r) => r.livekitRoom));

    const scheduleSlots: any[] = [];

    for (const g of groups) {
      if (g.schedules.length === 0) {
        // Fallback schedule slot if group has no schedules explicitly defined yet
        scheduleSlots.push({
          id: `sch-${g.id}-default`,
          day: "Dushanba",
          time: "18:00 - 19:30",
          groupName: g.name,
          courseName: g.course.name,
          room: g.room || "101-xona",
          studentsCount: g.students.length,
          isToday: currentDayOfWeek === "MONDAY",
          isLiveNow: activeLiveRoomSet.has(g.name),
        });
      } else {
        for (const s of g.schedules) {
          scheduleSlots.push({
            id: `sch-${s.id}`,
            day: DAY_MAP_UZ[s.dayOfWeek] || s.dayOfWeek,
            time: `${s.startTime} - ${s.endTime}`,
            groupName: g.name,
            courseName: g.course.name,
            room: g.room || "101-xona",
            studentsCount: g.students.length,
            isToday: s.dayOfWeek === currentDayOfWeek,
            isLiveNow: activeLiveRoomSet.has(g.name),
          });
        }
      }
    }

    return NextResponse.json(scheduleSlots);
  } catch (error: any) {
    console.error("Teacher schedule API error:", error);
    return NextResponse.json(
      { error: "Dars jadvalini yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
