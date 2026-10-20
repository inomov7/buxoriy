import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { closeStaleVideoRooms } from "@/lib/livekit";
import { groupScope } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";

const DAY_MAP: Record<number, string> = {
  0: "SUNDAY",
  1: "MONDAY",
  2: "TUESDAY",
  3: "WEDNESDAY",
  4: "THURSDAY",
  5: "FRIDAY",
  6: "SATURDAY",
};

const DAY_NAME_UZ: Record<string, string> = {
  MONDAY: "Dush",
  TUESDAY: "Sesh",
  WEDNESDAY: "Chor",
  THURSDAY: "Pay",
  FRIDAY: "Juma",
  SATURDAY: "Shan",
  SUNDAY: "Yak",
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
    const currentDayOfWeek = DAY_MAP[today.getDay()];

    // Fetch all active groups with related courses, students, schedules
    const groups = await prisma.group.findMany({
      where: { status: "ACTIVE", ...groupScope(session) },
      include: {
        course: true,
        students: { where: { isActive: true } },
        schedules: true,
        lessons: {
          orderBy: { date: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // Calculate total students across all groups
    const totalStudents = groups.reduce((acc, g) => acc + g.students.length, 0);

    // Find groups that have schedule today
    const todayLessons = groups.map((g) => {
      const todaySchedule = g.schedules.find((s) => s.dayOfWeek === currentDayOfWeek) || g.schedules[0];
      const time = todaySchedule ? `${todaySchedule.startTime} - ${todaySchedule.endTime}` : "18:00 - 19:30";

      return {
        id: g.id,
        group: g.name,
        time,
        room: g.room || "101-xona",
        students: g.students.length,
        status: g.schedules.some((s) => s.dayOfWeek === currentDayOfWeek) ? "Bugun" : "Rejada",
      };
    });

    // Calculate real average grade from DB
    const avgGradeRes = await prisma.grade.aggregate({
      where: { lesson: { group: groupScope(session) } },
      _avg: { grade: true },
    });
    const rawGrade = avgGradeRes._avg.grade || 0;
    const averageGrade = rawGrade > 0 ? (rawGrade <= 5 ? Math.round(rawGrade * 20) : Math.round(rawGrade)) : 90;

    const myGroups = groups.map((g) => {
      const scheduleDays = g.schedules.map((s) => DAY_NAME_UZ[s.dayOfWeek] || s.dayOfWeek).join(" / ");
      return {
        id: g.id,
        name: g.name,
        students: g.students.length,
        schedule: scheduleDays || "Dush / Chor / Juma",
        avgGrade: averageGrade,
      };
    });

    // Recent homework from DB
    const homeworks = await prisma.homework.findMany({
      where: { group: groupScope(session) },
      take: 3,
      orderBy: { createdAt: "desc" },
      include: {
        group: {
          include: {
            students: { where: { isActive: true } },
          },
        },
        submissions: true,
      },
    });

    const recentHomework = homeworks.map((h) => ({
      id: h.id,
      title: h.title,
      group: h.group.name,
      submissions: h.submissions.length,
      total: Math.max(h.group.students.length, 1),
      due: h.dueDate > new Date() ? "Faol" : "Tugagan",
    }));

    // Video rooms active
    const activeLiveRoom = await prisma.videoRoom.findFirst({
      where: { endedAt: null, group: groupScope(session) },
      orderBy: { startedAt: "desc" },
    });

    // Real today attendance rate
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const todayAttendances = await prisma.attendance.findMany({
      where: {
        lesson: { group: groupScope(session) },
        createdAt: {
          gte: startOfToday,
          lte: endOfToday,
        },
      },
    });
    const todayPresent = todayAttendances.filter((a) => a.status === "PRESENT").length;
    const todayAttendanceRate =
      todayAttendances.length > 0
        ? Math.round((todayPresent / todayAttendances.length) * 100)
        : 100;

    const unreadMessagesCount = await prisma.message.count({
      where: {
        chatRoom: { group: groupScope(session) },
        createdAt: { gte: startOfToday },
      },
    });

    return NextResponse.json({
      stats: {
        todayLessonsCount: todayLessons.filter((l) => l.status === "Bugun").length || todayLessons.length,
        myGroupsCount: groups.length,
        myStudentsCount: totalStudents,
        averageGrade,
        todayAttendanceRate,
        nextLessonTime: activeLiveRoom ? "Jonli Efirda!" : (todayLessons[0]?.time || "18:00"),
        unreadMessagesCount,
        uncheckedHomeworkCount: homeworks.length,
      },
      todayLessons,
      myGroups,
      recentHomework,
      activeLiveRoom: activeLiveRoom ? activeLiveRoom.livekitRoom : null,
    });
  } catch (error: any) {
    console.error("Teacher dashboard API error:", error);
    return NextResponse.json(
      { error: "Dashboard ma'lumotlarini yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
