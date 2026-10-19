import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const attendances = await prisma.attendance.findMany({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
      include: {
        lesson: {
          include: {
            group: {
              include: { course: true },
            },
          },
        },
      },
    });

    const response = attendances.map((a) => {
      let statusStr = "present";
      if (a.status === "ABSENT") statusStr = "absent";
      if (a.status === "LATE") statusStr = "late";

      return {
        id: a.id,
        lesson_id: a.lessonId,
        subject: a.lesson?.topic || a.lesson?.group?.course?.name || "Dars",
        date: a.lesson?.date ? a.lesson.date.toISOString() : a.createdAt.toISOString(),
        status: statusStr,
      };
    });

    return NextResponse.json(response);
  } catch (error: any) {
    console.error("Attendance API error:", error);
    return NextResponse.json({ error: "Davomatni yuklashda xatolik" }, { status: 500 });
  }
}
