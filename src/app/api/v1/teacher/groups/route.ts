import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { groupScope } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const groups = await prisma.group.findMany({
      where: groupScope(session),
      include: {
        course: true,
        teacher: { include: { user: true } },
        students: { where: { isActive: true } },
        schedules: true,
        lessons: {
          orderBy: { date: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const dayNameMap: Record<string, string> = {
      MONDAY: "Dush",
      TUESDAY: "Sesh",
      WEDNESDAY: "Chor",
      THURSDAY: "Pay",
      FRIDAY: "Juma",
      SATURDAY: "Shan",
      SUNDAY: "Yak",
    };

    const formatted = groups.map((g) => {
      const days = g.schedules.map((s) => dayNameMap[s.dayOfWeek] || s.dayOfWeek).join(" / ");
      const time = g.schedules[0] ? `${g.schedules[0].startTime} - ${g.schedules[0].endTime}` : "18:00 - 19:30";

      return {
        id: g.id,
        name: g.name,
        course: g.course.name,
        room: g.room || "Asosiy zal",
        days: days || "Dush / Chor / Juma",
        time,
        studentsCount: g.students.length,
        averageGrade: 85,
        attendanceRate: 92,
        nextLesson: "Bugun",
      };
    });

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("Teacher groups error:", error);
    return NextResponse.json(
      { error: "Guruhlarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
