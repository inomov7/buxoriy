import { prisma } from "@/lib/db";

/**
 * Operatorlar KPI (markaz bo‘yicha, prisma cheklangan): lidlar, javob vaqti, SLA, sifat, o‘quvchilar,
 * to‘lovlar (to‘lovdagi "lidni olib kelgan operator" bo‘yicha) va bonus.
 * Bonus = har yangi to‘lagan o‘quvchi uchun so‘m + davrdagi to‘lovlar summasidan foiz.
 */
const PAID = ["SUCCESS", "PARTIAL"] as const;

export async function operatorKpi(from: Date, to: Date, onlyOperatorId?: string) {
  const [operators, settings] = await Promise.all([
    prisma.callCenterOperator.findMany({
      where: { user: { isActive: true, role: "CALL_CENTER" }, ...(onlyOperatorId ? { id: onlyOperatorId } : {}) },
      select: { id: true, user: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.centerSettings.findFirst({ select: { operatorBonusPerStudent: true, operatorBonusPercent: true } }),
  ]);
  const ids = operators.map((o) => o.id);
  if (!ids.length) return { rows: [], bonus: { perStudent: settings?.operatorBonusPerStudent ?? 0, percent: settings?.operatorBonusPercent ?? 0 } };
  const [leads, payments] = await Promise.all([
    prisma.lead.findMany({
      where: { operatorId: { in: ids }, createdAt: { gte: from, lt: to } },
      select: { operatorId: true, createdAt: true, assignedAt: true, firstContactAt: true, slaWarnedAt: true, quality: true, student: { select: { id: true } } },
    }),
    prisma.payment.findMany({
      where: { salesOperatorId: { in: ids }, status: { in: [...PAID] }, paidAt: { gte: from, lt: to } },
      select: { salesOperatorId: true, studentId: true, amount: true },
    }),
  ]);
  // Yangi to‘lagan o‘quvchi: davrdan oldin to‘lovi yo‘q
  const studentIds = [...new Set(payments.map((p) => p.studentId))];
  const earlier = studentIds.length
    ? new Set((await prisma.payment.findMany({ where: { studentId: { in: studentIds }, status: { in: [...PAID] }, paidAt: { lt: from } }, select: { studentId: true }, distinct: ["studentId"] })).map((p) => p.studentId))
    : new Set<string>();
  const perStudent = settings?.operatorBonusPerStudent ?? 0;
  const percent = settings?.operatorBonusPercent ?? 0;

  const rows = operators.map((o) => {
    const ls = leads.filter((l) => l.operatorId === o.id);
    const contacted = ls.filter((l) => l.firstContactAt);
    const resp = contacted.map((l) => (l.firstContactAt!.getTime() - (l.assignedAt ?? l.createdAt).getTime()) / 60000).filter((m) => m >= 0);
    const ps = payments.filter((p) => p.salesOperatorId === o.id);
    const revenue = ps.reduce((a, p) => a + p.amount, 0);
    const newStudents = new Set(ps.filter((p) => !earlier.has(p.studentId)).map((p) => p.studentId)).size;
    const qualified = ls.filter((l) => l.quality === "QUALIFIED").length;
    const unqualified = ls.filter((l) => l.quality === "UNQUALIFIED").length;
    return {
      operatorId: o.id,
      name: `${o.user.firstName} ${o.user.lastName}`.trim(),
      leads: ls.length,
      contacted: contacted.length,
      avgResponseMin: resp.length ? Math.round(resp.reduce((a, b) => a + b, 0) / resp.length) : null,
      slaBreaches: ls.filter((l) => l.slaWarnedAt).length,
      qualified,
      unqualified,
      converted: ls.filter((l) => l.student).length,
      payments: ps.length,
      revenue,
      newStudents,
      bonus: newStudents * perStudent + Math.round((revenue * percent) / 100),
    };
  });
  return { rows, bonus: { perStudent, percent } };
}

export function kpiRange(sp: URLSearchParams) {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const now = new Date();
  const from = day.test(sp.get("from") ?? "") ? new Date(`${sp.get("from")}T00:00:00+05:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
  const toIn = day.test(sp.get("to") ?? "") ? new Date(`${sp.get("to")}T00:00:00+05:00`) : null;
  const to = toIn ? new Date(toIn.getTime() + 86_400_000) : new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return { from, to };
}
