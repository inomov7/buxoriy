import { NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { PLANS, type PlanId } from "@/lib/plans";

/** Creator: markazlarning tarif o‘zgartirish so‘rovlari (kutilayotganlar birinchi). */
export async function GET() {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const rows = await systemPrisma.planChangeRequest.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 50,
    include: { center: { select: { id: true, name: true, code: true, monthlyPrice: true } } },
  });
  const label = (p: string) => PLANS[p as PlanId]?.label ?? p;
  return NextResponse.json({
    pending: rows.filter((r) => r.status === "PENDING").length,
    requests: rows.map((r) => ({
      id: r.id,
      center: r.center,
      fromPlan: r.fromPlan,
      fromLabel: label(r.fromPlan),
      toPlan: r.toPlan,
      toLabel: label(r.toPlan),
      toPrice: PLANS[r.toPlan as PlanId]?.monthlyPrice ?? null,
      status: r.status,
      note: r.note,
      answer: r.answer,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
    })),
  });
}
