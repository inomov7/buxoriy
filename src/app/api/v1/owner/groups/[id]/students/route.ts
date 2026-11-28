import { createJoinRequest, JoinRequestError, needsTeacherApproval } from "@/lib/join-requests";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { generatePassword, passwordProblem } from "@/lib/passwords";
import { hashPassword, getSession } from "@/lib/auth";
import { studentCapacityError } from "@/lib/creator";
import { seatFreed } from "@/lib/waitlist";
import { attachPaymentsToGroup } from "@/lib/attribution";

/**
 * GET /api/v1/owner/groups/[id]/students
 * Guruhning barcha faol o'quvchilarini qaytarish
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const { id } = await params;

    const groupStudents = await prisma.groupStudent.findMany({
      where: { groupId: id, isActive: true },
      include: {
        student: {
          include: {
            user: true,
            attendances: true,
            grades: true,
          },
        },
      },
      orderBy: { joinedAt: "desc" },
    });

    const formatted = groupStudents.map((gs) => ({
      id: gs.student.id,
      groupStudentId: gs.id,
      fullName: `${gs.student.user.firstName} ${gs.student.user.lastName}`,
      phone: gs.student.user.phone,
      joinedAt: gs.joinedAt.toLocaleDateString("ru-RU"),
      isActive: gs.isActive,
      attendanceRate:
        gs.student.attendances.length > 0
          ? Math.round(
              (gs.student.attendances.filter((a) => a.status === "PRESENT").length /
                gs.student.attendances.length) *
                100
            )
          : 0,
      averageGrade:
        gs.student.grades.length > 0
          ? Math.round(
              gs.student.grades.reduce((s, g) => s + g.grade, 0) / gs.student.grades.length
            )
          : 0,
    }));

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Group students GET error:", error);
    return NextResponse.json(
      { error: "Guruh o'quvchilarini yuklashda xatolik" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/v1/owner/groups/[id]/students
 * Telefon raqami bo'yicha o'quvchini guruhga qo'shish
 * Agar User mavjud bo'lmasa — yangi User + Student yaratadi
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const { id: groupId } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { phone, login, firstName, lastName, password } = body;

    const rawPhone = (login || phone || "").trim();
    if (!rawPhone) {
      return NextResponse.json(
        { error: "Login yoki telefon raqami kiritilishi shart" },
        { status: 400 }
      );
    }

    // Guruhni tekshirish
    const group = await prisma.group.findUnique({ where: { id: groupId } });
    if (!group) {
      return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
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

    // Foydalanuvchini topish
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

    // Agar foydalanuvchi topilmasa — yangi yaratish
    if (!user) {
      const capacity = await studentCapacityError();
      if (capacity) return NextResponse.json({ error: capacity }, { status: 403 });
      const hashedPassword = await hashPassword(finalPassword);
      user = await prisma.user.create({
        data: {
          phone: cleanPhone,
          firstName: firstName?.trim() || "O'quvchi",
          lastName: lastName?.trim() || "Talaba",
          password: hashedPassword,
          role: "STUDENT",
          isActive: true,
        },
      });
    } else {
      // Agar foydalanuvchi mavjud bo'lsa va yangi parol kiritilgan bo'lsa — parolni yangilash
      if (password?.trim()) {
        const hashedPassword = await hashPassword(finalPassword);
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            password: hashedPassword,
            ...(firstName?.trim() ? { firstName: firstName.trim() } : {}),
            ...(lastName?.trim() ? { lastName: lastName.trim() } : {}),
          },
        });
      }
    }

    // Student record
    let student = await prisma.student.findFirst({
      where: { userId: user.id },
    });

    if (!student) {
      student = await prisma.student.create({
        data: { userId: user.id },
      });
    }

    // Operator / cheklangan xodim — ustoz tasdiqlagandan keyin qo‘shiladi
    if (await needsTeacherApproval(session)) {
      try {
        await createJoinRequest(session, groupId, student.id, typeof body.note === "string" ? body.note : null);
      } catch (e) {
        if (e instanceof JoinRequestError) return NextResponse.json({ error: e.message }, { status: e.status });
        throw e;
      }
      return NextResponse.json({
        success: true,
        pending: true,
        studentId: student.id,
        studentName: `${user.firstName} ${user.lastName}`,
        phone: user.phone,
        login: user.phone,
        password: finalPassword,
        isNewUser,
        message: `So‘rov ${group.name} guruhi ustoziga yuborildi — tasdiqlagach o‘quvchi qo‘shiladi`,
      }, { status: 202 });
    }

    // Allaqachon guruhda mavjudligini tekshirish
    const existing = await prisma.groupStudent.findFirst({
      where: { groupId, studentId: student.id },
    });

    if (existing) {
      if (existing.isActive) {
        return NextResponse.json(
          {
            error: "Bu o'quvchi allaqachon ushbu guruhda mavjud",
            studentName: `${user.firstName} ${user.lastName}`,
            login: user.phone,
            password: finalPassword,
          },
          { status: 400 }
        );
      }
      // Qayta faollashtirish
      await prisma.groupStudent.update({
        where: { id: existing.id },
        data: { isActive: true, leftAt: null },
      });
    } else {
      await prisma.groupStudent.create({
        data: {
          groupId,
          studentId: student.id,
        },
      });
    }

    await attachPaymentsToGroup(student.id, groupId).catch(() => 0);
    await audit(session.userId, "GROUP_STUDENT_ADD", "Group", group.id, {
      newValue: { group: group.name, student: `${user.firstName} ${user.lastName}`, phone: user.phone },
    });

    return NextResponse.json({
      success: true,
      studentId: student.id,
      studentName: `${user.firstName} ${user.lastName}`,
      phone: user.phone,
      login: user.phone,
      password: finalPassword,
      isNewUser,
      message: `O'quvchi muvaffaqiyatli ${group.name} guruhiga biriktirildi!`,
    }, { status: 201 });
  } catch (error: any) {
    console.error("Group add student POST error:", error);
    return NextResponse.json(
      { error: "O'quvchini guruhga qo'shishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/v1/owner/groups/[id]/students
 * O'quvchini guruhdan chiqarish
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const { id: groupId } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { studentId } = body;

    if (!studentId) {
      return NextResponse.json(
        { error: "O'quvchi ID kiritilishi shart" },
        { status: 400 }
      );
    }

    await prisma.groupStudent.updateMany({
      where: { groupId, studentId, isActive: true },
      data: { isActive: false, leftAt: new Date() },
    });

    await audit(session.userId, "GROUP_STUDENT_REMOVE", "Group", groupId, { newValue: { studentId } });
    // Navbatda kutayotganlar bo‘lsa — operatorlarga "joy bo‘shadi"
    void seatFreed(groupId).catch(() => 0);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Group remove student DELETE error:", error);
    return NextResponse.json(
      { error: "O'quvchini chiqarishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
