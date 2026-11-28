import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getCenterSettings } from "@/lib/center";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const courses = await prisma.course.findMany({
      include: {
        subject: true,
        groups: {
          include: {
            students: { where: { isActive: true } },
          },
        },
        tariffs: { orderBy: { sortOrder: "asc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = courses.map((c) => {
      const activeGroups = c.groups.length;
      const totalStudents = c.groups.reduce((acc, g) => acc + g.students.length, 0);

      return {
        id: c.id,
        name: c.name,
        subject: c.subject.name,
        description: c.description || "",
        price: c.price,
        subscriptionDays: c.subscriptionDays,
        duration: "3 oy",
        level: c.name.includes("B1") ? "Intermediate" : (c.name.includes("A1") ? "Beginner" : "Advanced"),
        activeGroups,
        totalStudents,
        isActive: c.isActive,
        tariffs: c.tariffs.map((t) => ({ id: t.id, name: t.name, months: t.months, price: t.price, isActive: t.isActive })),
      };
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Owner courses GET error:", error);
    return NextResponse.json({ error: "Kurslarni yuklashda xatolik" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { name, subjectName, price, description, subscriptionDays } = body;

    if (!name || !price) {
      return NextResponse.json({ error: "Kurs nomi va narxi ko'rsatilishi shart" }, { status: 400 });
    }

    // Find or create subject
    let subject = await prisma.subject.findFirst({
      where: { name: subjectName || "Umumiy" },
    });

    if (!subject) {
      subject = await prisma.subject.create({
        data: { name: subjectName || "Umumiy" },
      });
    }

    const course = await prisma.course.create({
      data: {
        name,
        subjectId: subject.id,
        price: Number(price),
        description: description || "",
        subscriptionDays: Number(subscriptionDays) || (await getCenterSettings()).defaultSubscriptionDays,
        isActive: true,
      },
    });

    await audit(session.userId, "COURSE_CREATE", "Course", course.id, {
      newValue: { name: course.name, price: course.price },
    });

    return NextResponse.json({ success: true, courseId: course.id }, { status: 201 });
  } catch (error: any) {
    console.error("Owner courses POST error:", error);
    return NextResponse.json({ error: "Kursni yaratishda xatolik yuz berdi" }, { status: 500 });
  }
}
