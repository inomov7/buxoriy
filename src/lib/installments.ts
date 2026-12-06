import { prisma, systemPrisma } from "@/lib/db";
import { recordPayment } from "@/lib/billing";
import { getCenterSettings } from "@/lib/center";
import { notifyUsers } from "@/lib/notify";
import { parentUsersOf } from "@/lib/parents";
import { sendSms } from "@/lib/sms";
import { telegramToUsers } from "@/lib/telegram";

/**
 * Bo‘lib to‘lash: kurs puli (masalan 3 oylik) N qismga bo‘linadi. Har qism to‘langanda oddiy to‘lov yoziladi
 * (chek, kassa, ustoz biriktiruvi bilan) va abonement to‘langan ulushga mutanosib uzayadi.
 * Muddati yaqinlashgan / o‘tgan qismlar uchun avtomatik eslatma.
 */
export class InstallmentError extends Error {}

const DAY = 86_400_000;

export interface PlanInput {
  studentId: string;
  courseId: string;
  groupId?: string | null;
  total: number;
  parts: number;
  months: number;
  firstDate: Date;
  intervalDays: number;
  note?: string | null;
  userId: string;
}

export async function createPlan(i: PlanInput) {
  if (!Number.isInteger(i.total) || i.total < 1000 || i.total > 1_000_000_000) throw new InstallmentError("Umumiy summa noto‘g‘ri");
  if (!Number.isInteger(i.parts) || i.parts < 2 || i.parts > 12) throw new InstallmentError("Qismlar soni 2–12");
  if (!Number.isInteger(i.months) || i.months < 1 || i.months > 24) throw new InstallmentError("Oylar soni 1–24");
  if (!Number.isInteger(i.intervalDays) || i.intervalDays < 7 || i.intervalDays > 92) throw new InstallmentError("Qismlar oralig‘i 7–92 kun");
  if (Number.isNaN(i.firstDate.getTime())) throw new InstallmentError("Birinchi to‘lov sanasi noto‘g‘ri");
  const [student, course] = await Promise.all([
    prisma.student.findUnique({ where: { id: i.studentId }, select: { id: true, user: { select: { centerId: true } } } }),
    prisma.course.findUnique({ where: { id: i.courseId }, select: { id: true } }),
  ]);
  if (!student) throw new InstallmentError("O‘quvchi topilmadi");
  if (!course) throw new InstallmentError("Kurs topilmadi");
  if (i.groupId && !(await prisma.group.findFirst({ where: { id: i.groupId, courseId: i.courseId }, select: { id: true } }))) {
    throw new InstallmentError("Guruh bu kursga tegishli emas");
  }
  const active = await prisma.installmentPlan.findFirst({ where: { studentId: i.studentId, courseId: i.courseId, status: "ACTIVE" }, select: { id: true } });
  if (active) throw new InstallmentError("Bu o‘quvchida shu kurs bo‘yicha faol bo‘lib to‘lash rejasi bor");
  const base = Math.floor(i.total / i.parts);
  return prisma.installmentPlan.create({
    data: {
      // Markaz o‘quvchidan aniq olinadi (so‘rovdan tashqarida ham — cron eslatmalari markazni bilishi kerak)
      centerId: student.user.centerId,
      studentId: i.studentId,
      courseId: i.courseId,
      groupId: i.groupId ?? null,
      total: i.total,
      months: i.months,
      note: i.note?.slice(0, 300) || null,
      createdById: i.userId,
      installments: {
        create: Array.from({ length: i.parts }, (_, k) => ({
          seq: k + 1,
          dueDate: new Date(i.firstDate.getTime() + k * i.intervalDays * DAY),
          amount: k === i.parts - 1 ? i.total - base * (i.parts - 1) : base,
        })),
      },
    },
    include: { installments: true },
  });
}

/** Rejaga to‘lov: summa navbatdagi qismlarga taqsimlanadi, abonement ulushga mutanosib uzayadi. */
export async function payPlan(planId: string, amount: number, method: string) {
  const plan = await prisma.installmentPlan.findUnique({ where: { id: planId }, include: { installments: { orderBy: { seq: "asc" } }, course: { select: { subscriptionDays: true } } } });
  if (!plan) throw new InstallmentError("Reja topilmadi");
  if (plan.status !== "ACTIVE") throw new InstallmentError("Reja faol emas");
  const remaining = plan.installments.reduce((a, x) => a + x.amount - x.paidAmount, 0);
  const sum = Math.round(amount);
  if (!Number.isFinite(sum) || sum <= 0) throw new InstallmentError("Summa noto‘g‘ri");
  if (sum > remaining) throw new InstallmentError(`Qolgan qarz ${remaining.toLocaleString("ru-RU")} so‘m — undan ko‘p to‘lab bo‘lmaydi`);
  const first = plan.installments.find((x) => x.paidAmount < x.amount);
  const days = Math.round((plan.months * (plan.course.subscriptionDays || 30) * sum) / plan.total);
  const now = new Date();
  // To‘lov, qismlarga taqsimlash va reja holati — bitta tranzaksiyada: biror qadam xato bersa hammasi bekor.
  // Parallel ikkinchi to‘lov (ikki marta bosish) shu yerda rad etiladi va uning to‘lovi ham yozilmaydi.
  const result = await recordPayment(
    {
      studentId: plan.studentId,
      courseId: plan.courseId,
      amount: sum,
      method,
      months: 1,
      days,
      groupId: plan.groupId,
      note: `Bo‘lib to‘lash: ${first?.seq ?? "?"}/${plan.installments.length}-qism`,
    },
    {
      inTx: async (tx) => {
        const claimed = await tx.installmentPlan.updateMany({
          where: { id: plan.id, updatedAt: plan.updatedAt, status: "ACTIVE" },
          data: { updatedAt: now, ...(sum === remaining ? { status: "COMPLETED" as const } : {}) },
        });
        if (!claimed.count) throw new InstallmentError("Reja hozirgina o‘zgardi — sahifani yangilab qayta urining");
        let left = sum;
        for (const x of plan.installments) {
          if (left <= 0) break;
          const need = x.amount - x.paidAmount;
          if (need <= 0) continue;
          const put = Math.min(need, left);
          left -= put;
          await tx.installment.update({ where: { id: x.id }, data: { paidAmount: x.paidAmount + put, ...(put === need ? { paidAt: now } : {}) } });
        }
      },
    }
  );
  return { ...result, days, completed: sum === remaining };
}

export function installmentState(x: { amount: number; paidAmount: number; dueDate: Date }, now = new Date()) {
  if (x.paidAmount >= x.amount) return "PAID" as const;
  if (x.dueDate.getTime() < now.getTime() - DAY) return "OVERDUE" as const;
  if (x.paidAmount > 0) return "PARTIAL" as const;
  return "UPCOMING" as const;
}

/** Cron: kuniga bir marta (10:00 dan keyin) — ertaga/bugun muddati va 1, 3 kun o‘tgan qismlar uchun eslatma. */
export async function installmentReminders(now = new Date()) {
  if (now.getHours() < 10) return 0;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const items = await systemPrisma.installment.findMany({
    where: { plan: { status: "ACTIVE" }, dueDate: { gte: new Date(today.getTime() - 4 * DAY), lt: new Date(today.getTime() + 2 * DAY) } },
    include: {
      plan: { select: { id: true, centerId: true, total: true, course: { select: { name: true } }, student: { select: { id: true, userId: true, parentPhone: true, user: { select: { firstName: true, phone: true } } } }, installments: { select: { id: true } } } },
    },
  });
  let sent = 0;
  for (const x of items) {
    if (x.paidAmount >= x.amount || !x.plan.centerId) continue;
    const due = new Date(x.dueDate);
    due.setHours(0, 0, 0, 0);
    const d = Math.round((due.getTime() - today.getTime()) / DAY);
    if (![1, 0, -1, -3].includes(d)) continue;
    const key = `installment:${x.id}:${d}`;
    try {
      await systemPrisma.reminderLog.create({ data: { key } });
    } catch {
      continue;
    }
    const cfg = await getCenterSettings(x.plan.centerId);
    const left = (x.amount - x.paidAmount).toLocaleString("ru-RU");
    const when = d === 1 ? "ertaga" : d === 0 ? "bugun" : `${-d} kun oldin`;
    const text = `${cfg.centerName}: ${x.plan.student.user.firstName}ning ${x.plan.course.name} bo‘yicha ${x.seq}/${x.plan.installments.length}-to‘lovi (${left} so‘m) muddati ${when}${d < 0 ? " o‘tgan" : ""}.`;
    const parents = (await parentUsersOf([x.plan.student.id])).get(x.plan.student.id) ?? [];
    const staff = await systemPrisma.user.findMany({ where: { centerId: x.plan.centerId, isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } }, select: { id: true } });
    await notifyUsers(staff.map((s) => s.id), { type: "SUBSCRIPTION", title: d < 0 ? "Bo‘lib to‘lash muddati o‘tdi" : "Bo‘lib to‘lash muddati", body: text.slice(0, 240), data: { planId: x.plan.id } }).catch(() => 0);
    if (cfg.telegramReminders) await telegramToUsers([x.plan.student.userId, ...parents], `💳 ${text}`).catch(() => 0);
    if (cfg.smsReminders && (d === 0 || d === -3)) {
      await sendSms(x.plan.student.parentPhone ?? x.plan.student.user.phone, text, { purpose: "installment_reminder", centerId: x.plan.centerId }).catch(() => null);
    }
    sent++;
  }
  return sent;
}
