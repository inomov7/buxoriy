import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { groupScope } from "@/lib/api-auth";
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
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { title, courseId, type, url, description } = body;

    if (!title) {
      return NextResponse.json({ error: "Material nomi kiritilishi shart" }, { status: 400 });
    }

    if (!url || !/^https?:\/\//i.test(url)) {
      return NextResponse.json({ error: "Material havolasi (http/https) kiritilishi shart" }, { status: 400 });
    }

    let course = courseId ? await prisma.course.findUnique({ where: { id: courseId } }) : null;
    if (!course) {
      // Kurs tanlanmagan bo'lsa — foydalanuvchining guruhi kursi
      const group = await prisma.group.findFirst({
        where: groupScope(session),
        include: { course: true },
      });
      course = group?.course ?? null;
    }
    if (!course) {
      return NextResponse.json({ error: "Kurs topilmadi" }, { status: 404 });
    }

    const created = await prisma.libraryFile.create({
      data: {
        title,
        courseId: course.id,
        uploadedById: session.userId,
        type: type || "PDF",
        url,
        description,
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
