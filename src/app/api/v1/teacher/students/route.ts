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
    const students = await prisma.student.findMany({
      where:
        session.role === "TEACHER"
          ? { groupStudents: { some: { isActive: true, group: groupScope(session) } } }
          : undefined,
      include: {
        user: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
        groupStudents: {
          where: { isActive: true },
          include: {
            group: true,
          },
        },
        attendances: true,
        grades: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = students.map((s) => {
      const groupName = s.groupStudents[0]?.group.name || "Guruhsiz";
      const totalAtt = s.attendances.length;
      const presentCount = s.attendances.filter((a) => a.status === "PRESENT").length;
      const attendanceRate = totalAtt > 0 ? Math.round((presentCount / totalAtt) * 100) : 100;

      const totalGrades = s.grades.length;
      const avgGrade =
        totalGrades > 0
          ? Math.round(s.grades.reduce((acc, g) => acc + g.grade, 0) / totalGrades)
          : 0;

      return {
        id: s.id,
        name: `${s.user.firstName} ${s.user.lastName}`.trim(),
        groupName,
        averageGrade: avgGrade,
        attendanceRate,
        homeworkRate: 100,
      };
    });

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("Teacher students error:", error);
    return NextResponse.json(
      { error: "O'quvchilarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
