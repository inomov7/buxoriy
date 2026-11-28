import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { generatePassword, passwordProblem } from "@/lib/passwords";
import { hashPassword, getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const teachers = await prisma.teacher.findMany({
      include: {
        user: true,
        groups: {
          include: {
            course: true,
            students: { where: { isActive: true } },
          },
        },
        subjects: {
          include: { subject: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = teachers.map((t) => {
      const subjectNames = t.subjects.map((s) => s.subject.name).join(", ") || t.specialty || "Fan ko'rsatilmagan";
      const totalStudents = t.groups.reduce((acc, g) => acc + g.students.length, 0);

      return {
        id: t.id,
        fullName: `${t.user.firstName} ${t.user.lastName}`,
        phone: t.user.phone,
        specialty: subjectNames,
        groupsCount: t.groups.length,
        studentsCount: totalStudents,
        rating: 4.9,
        salaryPercentage: 40,
        status: t.user.isActive ? "ACTIVE" : "ON_LEAVE",
        joinedAt: t.createdAt.toLocaleDateString("ru-RU"),
      };
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Owner teachers GET error:", error);
    return NextResponse.json({ error: "O'qituvchilarni yuklashda xatolik" }, { status: 500 });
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
    const { firstName, lastName, phone, specialty, password } = body;

    if (!firstName || !lastName || !phone) {
      return NextResponse.json({ error: "Barcha maydonlarni to'ldiring" }, { status: 400 });
    }

    // Telefon raqamini tozalash va formatlash
    let cleanPhone = phone.replace(/[^\d+]/g, "");
    if (!cleanPhone.startsWith("+")) {
      if (cleanPhone.startsWith("998")) {
        cleanPhone = "+" + cleanPhone;
      } else {
        cleanPhone = "+998" + cleanPhone;
      }
    }

    const rawTrimmed = phone.trim();
    const phoneNoPlus = cleanPhone.replace("+", "");

    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          { phone: cleanPhone },
          { phone: phoneNoPlus },
          { phone: rawTrimmed },
        ],
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Ushbu telefon raqamli (${cleanPhone}) foydalanuvchi allaqachon mavjud!` },
        { status: 400 }
      );
    }

    const providedPassword = typeof password === "string" ? password.trim() : "";
    const weak = providedPassword ? passwordProblem(providedPassword) : null;
    if (weak) {
      return NextResponse.json({ error: weak }, { status: 400 });
    }
    const finalPassword = providedPassword || generatePassword();
    const hashedPassword = await hashPassword(finalPassword);

    const user = await prisma.user.create({
      data: {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: cleanPhone,
        password: hashedPassword,
        role: "TEACHER",
        isActive: true,
      },
    });

    const teacher = await prisma.teacher.create({
      data: {
        userId: user.id,
        specialty: specialty?.trim() || "Ingliz tili",
      },
    });

    await audit(session.userId, "TEACHER_CREATE", "Teacher", teacher.id, {
      newValue: { name: `${firstName} ${lastName}`, phone },
    });

    return NextResponse.json(
      {
        success: true,
        teacherId: teacher.id,
        login: cleanPhone,
        password: finalPassword,
        teacherName: `${user.firstName} ${user.lastName}`,
        specialty: teacher.specialty,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("Owner teachers POST error:", error);
    return NextResponse.json(
      { error: "O'qituvchini qo'shishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
