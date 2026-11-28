import { createJoinRequest, JoinRequestError, needsTeacherApproval } from "@/lib/join-requests";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { authorize } from "@/lib/api-auth";
import { generatePassword, passwordProblem } from "@/lib/passwords";
import { hashPassword, getSession } from "@/lib/auth";
import { studentCapacityError } from "@/lib/creator";
import { attachPaymentsToGroup } from "@/lib/attribution";

export async function GET() {
  try {
    // Operator (call-center) ham o‘quvchilar ro‘yxatini ko‘radi — ruxsat: students.view
    const { error } = await authorize(["OWNER", "CALL_CENTER"]);
    if (error) return error;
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
          orderBy: { endDate: "desc" },
          take: 1,
          select: { status: true, endDate: true },
        },
        attendances: { select: { status: true } },
        lead: { select: { operator: { select: { user: { select: { firstName: true, lastName: true } } } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    const now = Date.now();
    const formatted = students.map((s) => {
      const activeGroup = s.groupStudents[0]?.group;
      const counted = s.attendances;
      const presentCount = counted.filter((a) => a.status !== "ABSENT").length;
      // Davomat yozuvi bo'lmasa — ko'rsatkich yo'q (null), o'ylab topilgan raqam emas
      const attendanceRate = counted.length > 0 ? Math.round((presentCount / counted.length) * 100) : null;

      const sub = s.subscriptions[0];
      const subActive = Boolean(sub && sub.status === "ACTIVE" && sub.endDate.getTime() >= now);
      const daysLeft = sub ? Math.ceil((sub.endDate.getTime() - now) / 86_400_000) : null;
      const status = !s.user.isActive ? "FROZEN" : subActive || !sub ? "ACTIVE" : "DEBTOR";

      return {
        id: s.id,
        fullName: `${s.user.firstName} ${s.user.lastName}`,
        phone: s.user.phone,
        parentPhone: s.parentPhone,
        groupName: activeGroup?.name || "Biriktirilmagan",
        courseName: activeGroup?.course.name || "Kurs tanlanmagan",
        teacherName: activeGroup?.teacher
          ? `${activeGroup.teacher.user.firstName} ${activeGroup.teacher.user.lastName}`
          : "Biriktirilmagan",
        subscription: sub ? { active: subActive, daysLeft, endDate: sub.endDate.toISOString() } : null,
        // Lidni olib kelgan operator
        operatorName: s.lead?.operator ? `${s.lead.operator.user.firstName} ${s.lead.operator.user.lastName}`.trim() : null,
        status,
        enrolledAt: s.createdAt.toLocaleDateString("ru-RU"),
        attendanceRate,
        lastLoginAt: s.user.lastLoginAt?.toISOString() ?? null,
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
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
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
      const capacity = await studentCapacityError();
      if (capacity) return NextResponse.json({ error: capacity }, { status: 403 });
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

    let pendingRequest = false;
    if (groupId && (await needsTeacherApproval(session))) {
      try {
        await createJoinRequest(session, groupId, student.id, null);
        pendingRequest = true;
      } catch (e) {
        if (!(e instanceof JoinRequestError)) throw e;
        return NextResponse.json({ error: `O‘quvchi yaratildi, lekin guruh so‘rovi yuborilmadi: ${e.message}`, studentId: student.id }, { status: e.status });
      }
    } else if (groupId) {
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
      await attachPaymentsToGroup(student.id, groupId).catch(() => 0);
    }

    await audit(session.userId, "STUDENT_CREATE", "Student", student.id, {
      newValue: { name: `${firstName} ${lastName}`, phone, groupId: groupId || null },
    });

    return NextResponse.json({
      success: true,
      pending: pendingRequest,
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
