import { NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { PLANS, type PlanId } from "@/lib/plans";

/** Super admin: markazning tarifi, to‘lov muddati va platformaga to‘lov fakturalari. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  const center = centerId ? await systemPrisma.center.findUnique({ where: { id: centerId } }) : null;
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const [invoices, students] = await Promise.all([
    systemPrisma.centerInvoice.findMany({ where: { centerId: center.id, status: { not: "VOID" } }, orderBy: { period: "desc" }, take: 24 }),
    systemPrisma.user.count({ where: { centerId: center.id, role: "STUDENT", isActive: true } }),
  ]);
  return NextResponse.json({
    plan: center.plan,
    planLabel: PLANS[center.plan as PlanId]?.label ?? center.plan,
    monthlyPrice: center.monthlyPrice,
    maxStudents: center.maxStudents,
    students,
    paidUntil: center.paidUntil?.toISOString() ?? null,
    invoices: invoices.map((i) => ({
      id: i.id,
      period: i.period,
      amount: i.amount,
      status: i.status,
      dueDate: i.dueDate.toISOString(),
      paidAt: i.paidAt?.toISOString() ?? null,
    })),
  });
}
