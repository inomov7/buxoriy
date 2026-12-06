import { Prisma } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { paymentSettings } from "@/lib/platform-settings";

/**
 * Markazlar bilan onlayn to'lovlar hisob-kitobi.
 * O'quvchilar Click/Payme orqali platforma egasining yagona merchant hisobiga to'laydi;
 * platforma komissiyani ushlab qolib, qolganini markazga o'tkazadi (CenterPayout).
 *
 * Faqat ilovadan boshlangan onlayn to'lovlar hisoblanadi (PaymentInvoice → Payment):
 * kassada "Click" deb qayd etilgan to'lov markazning o'z hisobiga tushgan, u bu yerga kirmaydi.
 * Har bir filtr aniq centerId bilan — chaqiruvchidan qat'i nazar.
 */

export class SettlementError extends Error {}

const DAY = 24 * 60 * 60 * 1000;

export async function globalCommissionBps(): Promise<number> {
  const pct = Number((await paymentSettings()).PLATFORM_COMMISSION_PERCENT || 0);
  return Number.isFinite(pct) && pct > 0 ? Math.round(pct * 100) : 0;
}

/** O'quvchi markazining hozirgi komissiya stavkasi (bazis punkt). */
export async function commissionBpsForStudent(studentId: string): Promise<number> {
  const student = await systemPrisma.student.findUnique({
    where: { id: studentId },
    select: { user: { select: { centerId: true } } },
  });
  const centerId = student?.user.centerId;
  const center = centerId
    ? await systemPrisma.center.findUnique({ where: { id: centerId }, select: { onlineCommissionBps: true } })
    : null;
  return center?.onlineCommissionBps ?? (await globalCommissionBps());
}

/** "YYYY-MM-DD" → mahalliy kun boshi; `to` — shu kun oxirigacha (keyingi kun boshi, eksklyuziv). */
export function parsePeriod(fromRaw: string | null, toRaw: string | null) {
  const day = (v: string | null) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const [y, m, d] = v.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const now = new Date();
  const from = day(fromRaw) ?? new Date(now.getFullYear(), now.getMonth(), 1);
  const toDay = day(toRaw) ?? new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = new Date(toDay.getTime() + DAY);
  if (to <= from) throw new SettlementError("Davr noto'g'ri tanlangan");
  if (to.getTime() - from.getTime() > 3700 * DAY) throw new SettlementError("Davr juda uzun");
  return { from, to };
}

export interface SettlementRow {
  centerId: string;
  centerName: string;
  centerCode: string;
  commissionPercent: number;
  /** Markazga alohida stavka qo'yilganmi (aks holda — umumiy) */
  customCommission: boolean;
  // Tanlangan davr
  collected: number;
  refunds: number;
  net: number;
  commission: number;
  owed: number;
  paidOut: number;
  payments: number;
  // Butun davr bo'yicha qoldiq: markazga hali o'tkazilmagan summa
  balance: number;
}

interface Agg {
  centerId: string;
  col_p: bigint | null;
  col_comm_p: bigint | null;
  col_nobps_p: bigint | null;
  ref_p: bigint | null;
  ref_comm_p: bigint | null;
  ref_nobps_p: bigint | null;
  col_all: bigint | null;
  col_comm_all: bigint | null;
  col_nobps_all: bigint | null;
  ref_all: bigint | null;
  ref_comm_all: bigint | null;
  ref_nobps_all: bigint | null;
  cnt_p: bigint | null;
}

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);

async function aggregate(from: Date, to: Date, centerIds: string[] | null): Promise<Map<string, Agg>> {
  const scope = centerIds ? Prisma.sql`AND u."centerId" IN (${Prisma.join(centerIds)})` : Prisma.empty;
  const inP = Prisma.sql`p."paidAt" >= ${from} AND p."paidAt" < ${to}`;
  const refP = Prisma.sql`p.status = 'REFUNDED' AND p."refundedAt" >= ${from} AND p."refundedAt" < ${to}`;
  const isRef = Prisma.sql`p.status = 'REFUNDED'`;
  const comm = Prisma.sql`ROUND(p.amount * i."commissionBps" / 10000.0)`;
  const rows = await systemPrisma.$queryRaw<Agg[]>`
    SELECT u."centerId" AS "centerId",
      SUM(p.amount) FILTER (WHERE ${inP}) AS col_p,
      SUM(${comm}) FILTER (WHERE ${inP} AND i."commissionBps" IS NOT NULL) AS col_comm_p,
      SUM(p.amount) FILTER (WHERE ${inP} AND i."commissionBps" IS NULL) AS col_nobps_p,
      SUM(p.amount) FILTER (WHERE ${refP}) AS ref_p,
      SUM(${comm}) FILTER (WHERE ${refP} AND i."commissionBps" IS NOT NULL) AS ref_comm_p,
      SUM(p.amount) FILTER (WHERE ${refP} AND i."commissionBps" IS NULL) AS ref_nobps_p,
      SUM(p.amount) AS col_all,
      SUM(${comm}) FILTER (WHERE i."commissionBps" IS NOT NULL) AS col_comm_all,
      SUM(p.amount) FILTER (WHERE i."commissionBps" IS NULL) AS col_nobps_all,
      SUM(p.amount) FILTER (WHERE ${isRef}) AS ref_all,
      SUM(${comm}) FILTER (WHERE ${isRef} AND i."commissionBps" IS NOT NULL) AS ref_comm_all,
      SUM(p.amount) FILTER (WHERE ${isRef} AND i."commissionBps" IS NULL) AS ref_nobps_all,
      COUNT(*) FILTER (WHERE ${inP}) AS cnt_p
    FROM "PaymentInvoice" i
    JOIN "Payment" p ON p.id = i."paymentId"
    JOIN "Student" s ON s.id = p."studentId"
    JOIN "User" u ON u.id = s."userId"
    WHERE i.status = 'PAID' AND p.status IN ('SUCCESS', 'PARTIAL', 'REFUNDED') AND u."centerId" IS NOT NULL ${scope}
    GROUP BY u."centerId"`;
  return new Map(rows.map((r) => [r.centerId, r]));
}

/**
 * Markazlar bo'yicha hisob-kitob. centerIds berilsa — faqat shu markazlar
 * (markaz egasi uchun doim faqat o'z markazi).
 */
export async function settlement(opts: { from: Date; to: Date; centerIds?: string[] }): Promise<SettlementRow[]> {
  const ids = opts.centerIds ?? null;
  const [centers, agg, payoutsP, payoutsAll, globalBps] = await Promise.all([
    systemPrisma.center.findMany({
      where: ids ? { id: { in: ids } } : undefined,
      select: { id: true, name: true, code: true, onlineCommissionBps: true },
      orderBy: { createdAt: "asc" },
    }),
    aggregate(opts.from, opts.to, ids),
    systemPrisma.centerPayout.groupBy({
      by: ["centerId"],
      where: { paidAt: { gte: opts.from, lt: opts.to }, ...(ids ? { centerId: { in: ids } } : {}) },
      _sum: { amount: true },
    }),
    systemPrisma.centerPayout.groupBy({
      by: ["centerId"],
      where: ids ? { centerId: { in: ids } } : undefined,
      _sum: { amount: true },
    }),
    globalCommissionBps(),
  ]);
  const paidP = new Map(payoutsP.map((p) => [p.centerId, p._sum.amount ?? 0]));
  const paidAll = new Map(payoutsAll.map((p) => [p.centerId, p._sum.amount ?? 0]));

  return centers.map((c) => {
    const a = agg.get(c.id);
    const bps = c.onlineCommissionBps ?? globalBps;
    // Komissiya snapshot'i yo'q eski to'lovlar uchun — hozirgi stavka
    const atRate = (v: bigint | null | undefined) => Math.round((n(v) * bps) / 10000);

    const collected = n(a?.col_p);
    const refunds = n(a?.ref_p);
    const commission = n(a?.col_comm_p) + atRate(a?.col_nobps_p) - (n(a?.ref_comm_p) + atRate(a?.ref_nobps_p));
    const net = collected - refunds;

    const netAll = n(a?.col_all) - n(a?.ref_all);
    const commAll = n(a?.col_comm_all) + atRate(a?.col_nobps_all) - (n(a?.ref_comm_all) + atRate(a?.ref_nobps_all));

    return {
      centerId: c.id,
      centerName: c.name,
      centerCode: c.code,
      commissionPercent: bps / 100,
      customCommission: c.onlineCommissionBps != null,
      collected,
      refunds,
      net,
      commission,
      owed: net - commission,
      paidOut: paidP.get(c.id) ?? 0,
      payments: n(a?.cnt_p),
      balance: netAll - commAll - (paidAll.get(c.id) ?? 0),
    };
  });
}

/** Davrda qabul qilingan yoki qaytarilgan onlayn to'lovlar ro'yxati (bitta markaz). */
export async function onlinePayments(centerId: string, from: Date, to: Date, take = 300) {
  const refundedInPeriod = await systemPrisma.payment.findMany({
    where: { status: "REFUNDED", refundedAt: { gte: from, lt: to }, student: { user: { centerId } } },
    select: { id: true },
  });
  const rows = await systemPrisma.paymentInvoice.findMany({
    where: {
      status: "PAID",
      student: { user: { centerId } },
      OR: [{ performedAt: { gte: from, lt: to } }, { paymentId: { in: refundedInPeriod.map((p) => p.id) } }],
    },
    orderBy: { performedAt: "desc" },
    take,
    select: {
      orderNumber: true,
      amount: true,
      provider: true,
      performedAt: true,
      commissionBps: true,
      paymentId: true,
      course: { select: { name: true } },
      student: { select: { user: { select: { firstName: true, lastName: true } } } },
    },
  });
  const payments = await systemPrisma.payment.findMany({
    where: { id: { in: rows.flatMap((r) => (r.paymentId ? [r.paymentId] : [])) } },
    select: { id: true, status: true, refundedAt: true },
  });
  const byId = new Map(payments.map((p) => [p.id, p]));
  return rows.map((r) => {
    const p = r.paymentId ? byId.get(r.paymentId) : undefined;
    return {
      orderNumber: r.orderNumber,
      date: r.performedAt?.toISOString() ?? null,
      student: `${r.student.user.firstName} ${r.student.user.lastName}`,
      course: r.course.name,
      provider: r.provider,
      amount: r.amount,
      commissionPercent: r.commissionBps != null ? r.commissionBps / 100 : null,
      refunded: p?.status === "REFUNDED",
      refundedAt: p?.refundedAt?.toISOString() ?? null,
    };
  });
}

export async function recentPayouts(centerIds: string[] | null, take = 100) {
  const rows = await systemPrisma.centerPayout.findMany({
    where: centerIds ? { centerId: { in: centerIds } } : undefined,
    orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
    take,
    include: { center: { select: { name: true } } },
  });
  return rows.map((p) => ({
    id: p.id,
    centerId: p.centerId,
    centerName: p.center.name,
    amount: p.amount,
    paidAt: p.paidAt.toISOString(),
    note: p.note,
  }));
}
