import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { closeStaleVideoRooms } from "@/lib/livekit";
import { groupScope } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";
import { dateKey } from "@/lib/overrides";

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
      // Jadvali belgilanmagan guruh ko‘rsatilmaydi (super admin «Dars jadvali»da belgilaydi)
      {
        for (const s of g.schedules) {
          scheduleSlots.push({
            id: `sch-${s.id}`,
            day: DAY_MAP_UZ[s.dayOfWeek] || s.dayOfWeek,
            time: `${s.startTime} - ${s.endTime}`,
            groupName: g.name,
            courseName: g.course.name,
            room: g.room || "—",
            studentsCount: g.students.length,
            isToday: s.dayOfWeek === currentDayOfWeek,
            isLiveNow: activeLiveRoomSet.has(g.name),
          });
        }
      }
    }

    // Yaqin 7 kundagi o‘zgarishlar: o‘z guruhlaridagi bekor/ko‘chirish va boshqa guruhda o‘rinbosarlik
    const teacher = session.role === "TEACHER" ? await prisma.teacher.findUnique({ where: { userId: session.userId }, select: { id: true } }) : null;
    const from = dateKey(today);
    const to = dateKey(new Date(today.getTime() + 7 * 86_400_000));
    const changes = await prisma.lessonOverride.findMany({
      where: {
        date: { gte: from, lte: to },
        OR: [{ groupId: { in: groups.map((g) => g.id) } }, ...(teacher ? [{ substituteTeacherId: teacher.id }] : [])],
      },
      include: { group: { select: { name: true, room: true, course: { select: { name: true } }, schedules: { select: { dayOfWeek: true, startTime: true, endTime: true } } } } },
      orderBy: { date: "asc" },
    });
    for (const c of changes) {
      const d = new Date(`${c.date}T00:00:00`);
      const sch = c.group.schedules.find((s) => s.dayOfWeek === DAY_INDEX_MAP[d.getDay()]);
      const note =
        c.kind === "CANCEL"
          ? `${c.date}: dars bekor qilingan`
          : c.kind === "MOVE" && c.newStart
            ? `${c.date} darsi ${c.newStart.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} ga ko‘chirildi`
            : teacher && c.substituteTeacherId === teacher.id
              ? `${c.date}: siz o‘rinbosarsiz`
              : `${c.date}: o‘rinbosar ustoz dars o‘tadi`;
      scheduleSlots.push({
        id: `ovr-${c.id}`,
        day: DAY_MAP_UZ[DAY_INDEX_MAP[d.getDay()]] ?? c.date,
        time: sch ? `${sch.startTime} - ${sch.endTime}` : "",
        groupName: c.group.name,
        courseName: c.group.course.name,
        room: c.group.room || "—",
        studentsCount: 0,
        isToday: c.date === from,
        isLiveNow: false,
        note: c.reason ? `${note} (${c.reason})` : note,
        kind: c.kind,
      });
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
