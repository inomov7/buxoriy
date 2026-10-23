import { randomInt } from "crypto";
import { prisma, systemPrisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { normalizeUzPhone } from "@/lib/creator";
import { monthKey, monthRange } from "@/lib/growth";

/**
 * Ota-ona kabineti: ota-ona telefon raqami bilan ilovaga kiradi (User.role = PARENT) va
 * farzandlarining davomati, baholari, to‘lovlari va oylik hisobotini ko‘radi.
 */

export const newParentPassword = () => String(randomInt(100000, 1_000_000));

/**
 * O‘quvchiga ota-ona biriktiradi: ota-ona hisobi (shu markazda, shu raqam) bo‘lmasa yaratiladi.
 * Joriy markaz konteksti ichida chaqiriladi (centerId avtomatik qo‘yiladi).
 * Yangi hisob yaratilsa yoki `resetPassword` bo‘lsa — vaqtinchalik parol qaytariladi (bir marta ko‘rsatish uchun).
 */
export async function ensureParentAccount(
  studentId: string,
  opts: { phone: string; name?: string | null; resetPassword?: boolean }
): Promise<{ userId: string; phone: string; password: string | null; created: boolean } | { error: string }> {
  const phone = normalizeUzPhone(opts.phone);
  if (!phone) return { error: "Ota-ona telefon raqami noto‘g‘ri" };
  const student = await prisma.student.findFirst({ where: { id: studentId }, select: { id: true, user: { select: { phone: true } } } });
  if (!student) return { error: "O‘quvchi topilmadi" };
  if (student.user.phone === phone) return { error: "Ota-ona raqami o‘quvchining o‘z raqamidan farq qilishi kerak" };

  const [firstName, ...rest] = (opts.name?.trim() || "Ota-ona").split(/\s+/);
  let parent = await prisma.user.findFirst({ where: { phone, role: "PARENT" } });
  const other = parent ? null : await prisma.user.findFirst({ where: { phone }, select: { role: true } });
  if (other) return { error: "Bu raqam markazda boshqa rol (xodim yoki o‘quvchi) uchun band" };

  let password: string | null = null;
  let created = false;
  if (!parent) {
    password = newParentPassword();
    parent = await prisma.user.create({
      data: { phone, firstName, lastName: rest.join(" "), role: "PARENT", password: await hashPassword(password) },
    });
    created = true;
  } else if (opts.resetPassword) {
    password = newParentPassword();
    await prisma.user.update({
      where: { id: parent.id },
      data: { password: await hashPassword(password), sessionVersion: { increment: 1 }, isActive: true },
    });
  }
  await prisma.parentLink.upsert({
    where: { parentUserId_studentId: { parentUserId: parent.id, studentId: student.id } },
    create: { parentUserId: parent.id, studentId: student.id },
    update: {},
  });
  await prisma.student.update({ where: { id: student.id }, data: { parentPhone: phone, parentName: opts.name?.trim() || null } });
  return { userId: parent.id, phone, password, created };
}

/** O‘quvchilarning ota-ona hisoblari (studentId → userId[]) — eslatmalar uchun, markazlar bo‘ylab. */
export async function parentUsersOf(studentIds: string[]) {
  const links = await systemPrisma.parentLink.findMany({
    where: { studentId: { in: studentIds }, parent: { isActive: true } },
    select: { studentId: true, parentUserId: true },
  });
  const map = new Map<string, string[]>();
  for (const l of links) map.set(l.studentId, [...(map.get(l.studentId) ?? []), l.parentUserId]);
  return map;
}

/** Farzand kartochkasi: guruh, davomat foizi, o‘rtacha baho, abonement va oxirgi to‘lov. */
export async function childSummary(studentId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [student, attendance, grades, subscription, lastPayment] = await Promise.all([
    prisma.student.findFirst({
      where: { id: studentId },
      select: {
        id: true,
        user: { select: { firstName: true, lastName: true, avatar: true } },
        groupStudents: {
          where: { isActive: true },
          select: { group: { select: { name: true, course: { select: { name: true } }, teacher: { select: { user: { select: { firstName: true, lastName: true } } } } } } },
        },
      },
    }),
    prisma.attendance.groupBy({ by: ["status"], where: { studentId, lesson: { date: { gte: since } } }, _count: true }),
    prisma.grade.aggregate({ where: { studentId, createdAt: { gte: since } }, _avg: { grade: true }, _count: true }),
    prisma.subscription.findFirst({ where: { studentId }, orderBy: { endDate: "desc" }, select: { endDate: true, status: true, course: { select: { name: true } } } }),
    prisma.payment.findFirst({
      where: { studentId, status: { in: ["SUCCESS", "PARTIAL"] } },
      orderBy: { createdAt: "desc" },
      select: { amount: true, createdAt: true },
    }),
  ]);
  if (!student) return null;
  const total = attendance.reduce((s, a) => s + a._count, 0);
  const present = attendance.filter((a) => a.status !== "ABSENT").reduce((s, a) => s + a._count, 0);
  const g = student.groupStudents[0]?.group;
  return {
    id: student.id,
    name: `${student.user.firstName} ${student.user.lastName}`.trim(),
    avatar: student.user.avatar,
    group: g ? { name: g.name, course: g.course.name, teacher: `${g.teacher.user.firstName} ${g.teacher.user.lastName}` } : null,
    attendancePercent: total ? Math.round((present / total) * 100) : null,
    lessons30d: total,
    averageGrade: grades._avg.grade != null ? Math.round(grades._avg.grade * 10) / 10 : null,
    gradesCount: grades._count,
    subscription: subscription
      ? {
          course: subscription.course.name,
          endDate: subscription.endDate.toISOString(),
          daysLeft: Math.ceil((subscription.endDate.getTime() - Date.now()) / 86_400_000),
        }
      : null,
    lastPayment: lastPayment ? { amount: lastPayment.amount, date: lastPayment.createdAt.toISOString() } : null,
  };
}

/** Farzandning batafsil sahifasi: davomat, baholar, to‘lovlar (so‘nggi 3 oy). */
export async function childDetail(studentId: string) {
  const summary = await childSummary(studentId);
  if (!summary) return null;
  const { from } = monthRange(monthKey(new Date(Date.now() - 62 * 86_400_000)));
  const [attendance, grades, payments] = await Promise.all([
    prisma.attendance.findMany({
      where: { studentId, lesson: { date: { gte: from } } },
      orderBy: { lesson: { date: "desc" } },
      take: 60,
      select: { id: true, status: true, lesson: { select: { date: true, topic: true, group: { select: { name: true } } } } },
    }),
    prisma.grade.findMany({
      where: { studentId, createdAt: { gte: from } },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, grade: true, comment: true, createdAt: true, lesson: { select: { topic: true, group: { select: { name: true } } } } },
    }),
    prisma.payment.findMany({
      where: { studentId },
      orderBy: { createdAt: "desc" },
      take: 24,
      select: { id: true, amount: true, status: true, provider: true, createdAt: true, course: { select: { name: true } } },
    }),
  ]);
  return {
    ...summary,
    attendance: attendance.map((a) => ({
      id: a.id,
      status: a.status,
      date: a.lesson.date.toISOString(),
      topic: a.lesson.topic,
      group: a.lesson.group.name,
    })),
    grades: grades.map((g) => ({
      id: g.id,
      grade: g.grade,
      comment: g.comment,
      date: g.createdAt.toISOString(),
      topic: g.lesson.topic,
      group: g.lesson.group.name,
    })),
    payments: payments.map((p) => ({
      id: p.id,
      amount: p.amount,
      status: p.status,
      provider: p.provider,
      date: p.createdAt.toISOString(),
      course: p.course.name,
    })),
  };
}
