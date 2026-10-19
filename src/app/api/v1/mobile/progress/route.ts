import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    // Get all grades for this student
    const grades = await prisma.grade.findMany({
      where: { studentId: student.id },
      include: {
        lesson: {
          include: {
            group: {
              include: { course: { include: { subject: true } } },
            },
          },
        },
      },
    });

    // Get attendance for this student
    const attendances = await prisma.attendance.findMany({
      where: { studentId: student.id },
    });

    const totalAttendance = attendances.length;
    const presentCount = attendances.filter((a) => a.status === "PRESENT").length;
    const attendancePercent = totalAttendance > 0 ? Math.round((presentCount / totalAttendance) * 100) : 100;

    // Detect if grades are 5-point scale (standard) or 100-point scale
    const highestGrade = grades.length > 0 ? Math.max(...grades.map((g) => g.grade)) : 5;
    const gradeScale = highestGrade <= 5 ? 5 : 100;

    // Group grades by subject
    const subjectMap: Record<string, { total: number; count: number }> = {};

    grades.forEach((g) => {
      const subjectName = g.lesson?.group?.course?.subject?.name || g.lesson?.group?.course?.name || "Arab tili";
      if (!subjectMap[subjectName]) {
        subjectMap[subjectName] = { total: 0, count: 0 };
      }
      subjectMap[subjectName].total += g.grade;
      subjectMap[subjectName].count += 1;
    });

    const subjectProgress = Object.entries(subjectMap).map(([subject, data]) => ({
      subject,
      percentage: data.count > 0 ? Math.min(100, Math.round((data.total / (data.count * gradeScale)) * 100)) : 100,
      gradeCount: data.count,
      averageGrade: data.count > 0 ? Math.round((data.total / data.count) * 10) / 10 : 5,
    }));

    // Overall progress = average of subject percentages + attendance weight
    const subjectAvg = subjectProgress.length > 0
      ? subjectProgress.reduce((sum, s) => sum + s.percentage, 0) / subjectProgress.length
      : 0;
    const overallProgress = Math.round(subjectAvg * 0.7 + attendancePercent * 0.3);

    return NextResponse.json({
      overallProgress,
      attendancePercent,
      subjectProgress,
      totalGrades: grades.length,
      totalLessonsAttended: presentCount,
      totalLessons: totalAttendance,
    });
  } catch (error: any) {
    console.error("Mobile progress GET error:", error);
    return NextResponse.json({ error: "O'zlashtirish ma'lumotlarini yuklashda xatolik" }, { status: 500 });
  }
}
