import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    // Find courses student is enrolled in
    const groupStudents = await prisma.groupStudent.findMany({
      where: { studentId: student.id, isActive: true },
      include: { group: { include: { course: true } } },
    });

    const courseIds = groupStudents.map((gs) => gs.group.courseId);

    // Get library files for those courses
    const files = await prisma.libraryFile.findMany({
      where: courseIds.length > 0 ? { courseId: { in: courseIds } } : {},
      include: { course: true },
      orderBy: { createdAt: "desc" },
    });

    const result = files.map((f) => {
      let typeStr = "pdf";
      if (f.type === "VIDEO") typeStr = "video";
      else if (f.type === "BOOK") typeStr = "book";
      else if (f.type === "TEST") typeStr = "test";
      else if (f.type === "MATERIAL") typeStr = "material";
      else if (f.type === "IMAGE") typeStr = "material";

      return {
        id: f.id,
        title: f.title,
        description: f.description || null,
        type: typeStr,
        url: f.url,
        courseName: f.course.name,
        size: f.size || 0,
        createdAt: f.createdAt.toISOString(),
      };
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Mobile library GET error:", error);
    return NextResponse.json({ error: "Kutubxonani yuklashda xatolik" }, { status: 500 });
  }
}
