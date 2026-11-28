import type { Prisma, SalaryRule } from "@prisma/client";
import { prisma } from "@/lib/db";
import { monthKey, monthRange } from "@/lib/growth";

/**
 * Markaz moliyasi: tushum (to‘lovlar), xarajatlar, ustoz oyligi va sof foyda.
 * Barcha so‘rovlar joriy markaz bilan avtomatik cheklanadi (src/lib/tenant.ts).
 */

export const EXPENSE_CATEGORIES = {
  RENT: "Ijara",
  UTILITIES: "Kommunal",
  MARKETING: "Reklama",
  SUPPLIES: "Jihoz va kanstovar",
  TAX: "Soliq",
  OTHER: "Boshqa",
} as const;
export type ExpenseCategory = keyof typeof EXPENSE_CATEGORIES;
export const isExpenseCategory = (v: unknown): v is ExpenseCategory => typeof v === "string" && v in EXPENSE_CATEGORIES;

const PAID = { in: ["SUCCESS", "PARTIAL"] as ("SUCCESS" | "PARTIAL")[] };

/** Filial bo‘yicha o‘quvchi sharti (filial guruhlaridan birida o‘qiydi). */
const branchStudent = (branchId?: string | null): Prisma.PaymentWhereInput =>
  branchId ? { student: { groupStudents: { some: { group: { branchId } } } } } : {};

export async function monthRevenue(month: string, branchId?: string | null) {
  const { from, to } = monthRange(month);
  const agg = await prisma.payment.aggregate({
    where: { status: PAID, createdAt: { gte: from, lt: to }, ...branchStudent(branchId) },
    _sum: { amount: true },
  });
  return agg._sum.amount ?? 0;
}

export async function monthExpenses(month: string, branchId?: string | null) {
  const { from, to } = monthRange(month);
  const rows = await prisma.expense.groupBy({
    by: ["category"],
    where: { date: { gte: from, lt: to }, ...(branchId ? { branchId } : {}) },
    _sum: { amount: true },
  });
  const byCategory = Object.fromEntries(rows.map((r) => [r.category, r._sum.amount ?? 0])) as Record<string, number>;
  return { total: Object.values(byCategory).reduce((s, n) => s + n, 0), byCategory };
}

export interface SalaryLine {
  teacherId: string;
  name: string;
  rule: { type: SalaryRule["type"]; amount: number } | null;
  lessons: number;
  students: number;
  revenue: number;
  amount: number;
  paid: { amount: number; paidAt: string } | null;
}

/** Ustoz oyligi qoidasi bo‘yicha hisob (dars / o‘quvchi boshiga, foiz yoki belgilangan). */
export function salaryAmount(rule: { type: SalaryRule["type"]; amount: number } | null, m: { lessons: number; students: number; revenue: number }) {
  if (!rule) return 0;
  switch (rule.type) {
    case "FIXED":
      return rule.amount;
    case "PER_LESSON":
      return rule.amount * m.lessons;
    case "PER_STUDENT":
      return rule.amount * m.students;
    case "PERCENT":
      return Math.round((m.revenue * rule.amount) / 100);
  }
}

/** Oy uchun barcha ustozlarning oyligi (to‘langanlari bilan). */
export async function monthSalaries(month: string, onlyTeacherId?: string): Promise<SalaryLine[]> {
  const { from, to } = monthRange(month);
  const teachers = await prisma.teacher.findMany({
    where: { user: { isActive: true }, ...(onlyTeacherId ? { id: onlyTeacherId } : {}) },
    select: {
      id: true,
      user: { select: { firstName: true, lastName: true } },
      salaryRule: { select: { type: true, amount: true } },
      groups: { select: { id: true, courseId: true, students: { where: { isActive: true }, select: { studentId: true } } } },
      payouts: { where: { month }, select: { amount: true, paidAt: true } },
    },
  });
  return Promise.all(
    teachers.map(async (t) => {
      const studentIds = [...new Set(t.groups.flatMap((g) => g.students.map((s) => s.studentId)))];
      const courseIds = [...new Set(t.groups.map((g) => g.courseId))];
      const [lessons, revenue] = await Promise.all([
        prisma.lesson.count({ where: { teacherId: t.id, date: { gte: from, lt: to } } }),
        // Foiz oylik: to‘lov paytida shu ustozga biriktirilgan to‘lovlar (guruh almashsa ham to‘g‘ri);
        // biriktiruvsiz eski to‘lovlar — ustozning hozirgi guruhlari bo‘yicha
        Promise.all([
          prisma.payment.aggregate({ where: { status: PAID, createdAt: { gte: from, lt: to }, teacherId: t.id }, _sum: { amount: true } }),
          studentIds.length
            ? prisma.payment.aggregate({
                where: { status: PAID, createdAt: { gte: from, lt: to }, teacherId: null, studentId: { in: studentIds }, courseId: { in: courseIds } },
                _sum: { amount: true },
              })
            : null,
        ]).then(([own, legacy]) => (own._sum.amount ?? 0) + (legacy?._sum.amount ?? 0)),
      ]);
      const metrics = { lessons, students: studentIds.length, revenue };
      const payout = t.payouts[0];
      return {
        teacherId: t.id,
        name: `${t.user.firstName} ${t.user.lastName}`.trim(),
        rule: t.salaryRule,
        ...metrics,
        amount: salaryAmount(t.salaryRule, metrics),
        paid: payout ? { amount: payout.amount, paidAt: payout.paidAt.toISOString() } : null,
      };
    })
  );
}

/** So‘nggi N oy: tushum, xarajat, oylik va sof foyda. */
export async function financeSeries(months = 6, branchId?: string | null) {
  const now = new Date();
  const keys = Array.from({ length: months }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1)));
  return Promise.all(
    keys.map(async (month) => {
      const [revenue, expenses, payouts] = await Promise.all([
        monthRevenue(month, branchId),
        monthExpenses(month, branchId),
        // Oyliklar filial bo‘yicha bo‘linmaydi — umumiy hisobda
        branchId ? Promise.resolve(0) : prisma.salaryPayout.aggregate({ where: { month }, _sum: { amount: true } }).then((a) => a._sum.amount ?? 0),
      ]);
      return { month, revenue, expenses: expenses.total, salaries: payouts, net: revenue - expenses.total - payouts };
    })
  );
}

/** Filiallar kesimida: o‘quvchilar, guruhlar, oy tushumi va xarajati. */
export async function branchReport(month: string) {
  const branches = await prisma.branch.findMany({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
  return Promise.all(
    branches.map(async (b) => {
      const [groups, students, revenue, expenses] = await Promise.all([
        prisma.group.count({ where: { branchId: b.id, status: "ACTIVE" } }),
        prisma.groupStudent
          .findMany({ where: { isActive: true, group: { branchId: b.id } }, select: { studentId: true }, distinct: ["studentId"] })
          .then((r) => r.length),
        monthRevenue(month, b.id),
        monthExpenses(month, b.id),
      ]);
      return { id: b.id, name: b.name, address: b.address, groups, students, revenue, expenses: expenses.total, net: revenue - expenses.total };
    })
  );
}
