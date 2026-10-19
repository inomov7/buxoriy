import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const grades = await prisma.grade.findMany({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
      include: {
        teacher: true,
        lesson: {
          include: {
            group: {
              include: { course: true },
            },
          },
        },
      },
    });

    const response = grades.map((g) => ({
      id: g.id,
      subject: g.lesson?.topic || g.lesson?.group?.course?.name || "Fan",
      value: g.grade,
      comment: g.comment || "Yaxshi natija",
      teacher_name: g.teacher ? `${g.teacher.firstName} ${g.teacher.lastName}`.trim() : "O'qituvchi",
      date: g.createdAt.toISOString(),
    }));

    return NextResponse.json(response);
  } catch (error: any) {
    console.error("Grades API error:", error);
    return NextResponse.json({ error: "Baholarni yuklashda xatolik" }, { status: 500 });
  }
}
