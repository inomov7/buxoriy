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
    const students = await prisma.student.findMany({
      include: {
        user: true,
        groupStudents: {
          where: { isActive: true },
          include: {
            group: {
              include: {
                course: true,
                teacher: { include: { user: true } },
              },
            },
          },
        },
        subscriptions: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        attendances: true,
        grades: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = students.map((s) => {
      const activeGroup = s.groupStudents[0]?.group;
      const presentCount = s.attendances.filter((a) => a.status === "PRESENT").length;
      const attendanceRate =
        s.attendances.length > 0
          ? Math.round((presentCount / s.attendances.length) * 100)
          : 90;

      return {
        id: s.id,
        fullName: `${s.user.firstName} ${s.user.lastName}`,
        phone: s.user.phone,
        groupName: activeGroup?.name || "Biriktirilmagan",
        courseName: activeGroup?.course.name || "Kurs tanlanmagan",
        teacherName: activeGroup?.teacher
          ? `${activeGroup.teacher.user.firstName} ${activeGroup.teacher.user.lastName}`
          : "Biriktirilmagan",
        balance: s.subscriptions[0]?.status === "ACTIVE" ? 500000 : 0,
        status: s.user.isActive ? "ACTIVE" : "FROZEN",
        enrolledAt: s.createdAt.toLocaleDateString("ru-RU"),
        attendanceRate,
      };
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Owner students GET error:", error);
    return NextResponse.json({ error: "O'quvchilarni yuklashda xatolik" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json();
    const { firstName, lastName, phone, password, groupId } = body;

    const rawPhone = (phone || "").trim();
    if (!firstName?.trim() || !rawPhone) {
      return NextResponse.json({ error: "Ism va telefon raqami kiritilishi shart" }, { status: 400 });
    }

    // Telefon raqamni tozalash
    let cleanPhone = rawPhone.replace(/[^\d+]/g, "");
    if (!cleanPhone.startsWith("+")) {
      if (cleanPhone.startsWith("998")) {
        cleanPhone = "+" + cleanPhone;
      } else {
        cleanPhone = "+998" + cleanPhone;
      }
    }

    const providedPassword = typeof password === "string" ? password.trim() : "";
    const weak = providedPassword ? passwordProblem(providedPassword) : null;
    if (weak) {
      return NextResponse.json({ error: weak }, { status: 400 });
    }
    const finalPassword = providedPassword || generatePassword();

    // Foydalanuvchini tekshirish
    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { phone: cleanPhone },
          { phone: cleanPhone.replace("+", "") },
          { phone: rawPhone },
        ],
      },
    });

    const isNewUser = !user;

    if (!user) {
      const hashedPassword = await hashPassword(finalPassword);
      user = await prisma.user.create({
        data: {
          firstName: firstName.trim(),
          lastName: (lastName || "Talaba").trim(),
          phone: cleanPhone,
          password: hashedPassword,
          role: "STUDENT",
          isActive: true,
        },
      });
    } else {
      if (password?.trim()) {
        const hashedPassword = await hashPassword(finalPassword);
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            password: hashedPassword,
            firstName: firstName.trim(),
            ...(lastName ? { lastName: lastName.trim() } : {}),
          },
        });
      }
    }

    let student = await prisma.student.findFirst({
      where: { userId: user.id },
    });

    if (!student) {
      student = await prisma.student.create({
        data: { userId: user.id },
      });
    }

    if (groupId) {
      const existingGs = await prisma.groupStudent.findFirst({
        where: { groupId, studentId: student.id },
      });
      if (existingGs) {
        if (!existingGs.isActive) {
          await prisma.groupStudent.update({
            where: { id: existingGs.id },
            data: { isActive: true, leftAt: null },
          });
        }
      } else {
        await prisma.groupStudent.create({
          data: {
            groupId,
            studentId: student.id,
          },
        });
      }
    }

    await audit(session.userId, "STUDENT_CREATE", "Student", student.id, {
      newValue: { name: `${firstName} ${lastName}`, phone, groupId: groupId || null },
    });

    return NextResponse.json({
      success: true,
      studentId: student.id,
      studentName: `${user.firstName} ${user.lastName}`,
      phone: user.phone,
      login: user.phone,
      password: finalPassword,
      isNewUser,
    }, { status: 201 });
  } catch (error: any) {
    console.error("Owner students POST error:", error);
    return NextResponse.json({ error: "O'quvchini qo'shishda xatolik yuz berdi" }, { status: 500 });
  }
}
