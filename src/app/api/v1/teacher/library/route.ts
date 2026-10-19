import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const files = await prisma.libraryFile.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        course: true,
      },
    });

    const result = files.map((f) => {
      const sizeMb = f.size ? `${(f.size / (1024 * 1024)).toFixed(1)} MB` : "—";
      return {
        id: f.id,
        title: f.title,
        subject: f.course.name,
        courseId: f.courseId,
        fileType: f.type,
        fileSize: sizeMb,
        downloadsCount: 0,
        url: f.url,
        uploadedAt: f.createdAt.toLocaleDateString("uz-UZ"),
      };
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Library GET error:", error);
    return NextResponse.json({ error: "Kutubxona materiallarini yuklashda xatolik" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json();
    const { title, courseId, type, url, description } = body;

    if (!title) {
      return NextResponse.json({ error: "Material nomi kiritilishi shart" }, { status: 400 });
    }

    const course = courseId ? await prisma.course.findUnique({ where: { id: courseId } }) : await prisma.course.findFirst();
    const user = await prisma.user.findFirst({ where: { role: "TEACHER" } }) || await prisma.user.findFirst();

    if (!course || !user) {
      return NextResponse.json({ error: "Kurs yoki foydalanuvchi topilmadi" }, { status: 404 });
    }

    const created = await prisma.libraryFile.create({
      data: {
        title,
        courseId: course.id,
        uploadedById: user.id,
        type: type || "PDF",
        url: url || "https://example.com/material.pdf",
        description,
        size: 15728640,
      },
      include: { course: true },
    });

    return NextResponse.json({
      id: created.id,
      title: created.title,
      subject: created.course.name,
      courseId: created.courseId,
      fileType: created.type,
      fileSize: "15.0 MB",
      downloadsCount: 0,
      url: created.url,
      uploadedAt: created.createdAt.toLocaleDateString("uz-UZ"),
    });
  } catch (error: any) {
    console.error("Library POST error:", error);
    return NextResponse.json({ error: "Material yuklashda xatolik" }, { status: 500 });
  }
}
