import { NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { billingOverview, ensureMonthlyInvoices } from "@/lib/center-billing";

/** Platforma moliyasi: MRR grafigi, hodisalar (yangi / tarif oshdi / ketdi) va hisob-fakturalar. */
export async function GET() {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const [overview, invoices] = await Promise.all([
    billingOverview(12),
    systemPrisma.centerInvoice.findMany({
      orderBy: [{ status: "asc" }, { dueDate: "desc" }],
      take: 200,
      include: { center: { select: { name: true, code: true } } },
    }),
  ]);
  const now = new Date();
  return NextResponse.json({
    ...overview,
    invoices: invoices.map((i) => ({
      id: i.id,
      centerId: i.centerId,
      centerName: i.center.name,
      centerCode: i.center.code,
      period: i.period,
      amount: i.amount,
      status: i.status,
      overdue: i.status === "UNPAID" && i.dueDate < now,
      dueDate: i.dueDate.toISOString(),
      paidAt: i.paidAt?.toISOString() ?? null,
      method: i.method,
    })),
    unpaidTotal: invoices.filter((i) => i.status === "UNPAID").reduce((s, i) => s + i.amount, 0),
  });
}

/** Joriy oy uchun yetishmayotgan hisob-fakturalarni yaratish. */
export async function POST() {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  return NextResponse.json({ created: await ensureMonthlyInvoices() });
}
