import type { CashShift } from "@prisma/client";
import { prisma } from "@/lib/db";

const PAID = { in: ["SUCCESS", "PARTIAL"] as ("SUCCESS" | "PARTIAL")[] };

/** Smena davomidagi tushum: usullar bo‘yicha, naqd qaytarishlar va kassada bo‘lishi kerak bo‘lgan naqd. */
export async function shiftTotals(shift: Pick<CashShift, "openedAt" | "closedAt" | "openingCash">) {
  const until = shift.closedAt ?? new Date();
  const [payments, refunds] = await Promise.all([
    prisma.payment.groupBy({
      by: ["provider"],
      where: { status: PAID, createdAt: { gte: shift.openedAt, lte: until } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.payment.aggregate({
      where: { status: "REFUNDED", provider: "CASH", refundedAt: { gte: shift.openedAt, lte: until } },
      _sum: { amount: true },
    }),
  ]);
  const byMethod = payments.map((p) => ({ method: p.provider, amount: p._sum.amount ?? 0, count: p._count._all }));
  const cash = byMethod.find((m) => m.method === "CASH")?.amount ?? 0;
  const refundedCash = refunds._sum.amount ?? 0;
  return {
    byMethod,
    total: byMethod.reduce((s, m) => s + m.amount, 0),
    cash,
    refundedCash,
    expectedCash: shift.openingCash + cash - refundedCash,
  };
}
