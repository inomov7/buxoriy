import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { logCenterEvent } from "@/lib/center-billing";
import { isPlanId, PLANS } from "@/lib/plans";

type Params = { params: Promise<{ id: string }> };

/** { approve: boolean, answer? } — tasdiqlansa markaz tarifi, o‘quvchilar chegarasi va oylik narx yangilanadi. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const { id } = await params;
  const request = await systemPrisma.planChangeRequest.findUnique({
    where: { id },
    include: { center: { select: { id: true, name: true, plan: true, monthlyPrice: true } } },
  });
  if (!request) return NextResponse.json({ error: "So‘rov topilmadi" }, { status: 404 });
  if (request.status !== "PENDING") return NextResponse.json({ error: "So‘rov allaqachon ko‘rib chiqilgan" }, { status: 409 });

  const body = await req.json().catch(() => ({}));
  const approve = body.approve === true;
  const answer = typeof body.answer === "string" ? body.answer.trim().slice(0, 500) || null : null;
  if (approve && !isPlanId(request.toPlan)) return NextResponse.json({ error: "Noma'lum tarif" }, { status: 400 });

  if (approve) {
    const plan = PLANS[request.toPlan as keyof typeof PLANS];
    await systemPrisma.$transaction([
      systemPrisma.center.update({ where: { id: request.centerId }, data: { plan: request.toPlan, maxStudents: plan.maxStudents, monthlyPrice: plan.monthlyPrice } }),
      systemPrisma.planChangeRequest.update({ where: { id }, data: { status: "APPROVED", answer, decidedAt: new Date() } }),
    ]);
    await logCenterEvent(request.centerId, "PLAN_CHANGED", {
      fromPlan: request.center.plan,
      toPlan: request.toPlan,
      fromPrice: request.center.monthlyPrice,
      toPrice: plan.monthlyPrice,
      note: "Super admin so‘rovi bo‘yicha",
    });
  } else {
    await systemPrisma.planChangeRequest.update({ where: { id }, data: { status: "REJECTED", answer, decidedAt: new Date() } });
  }
  await audit(session.userId, approve ? "PLAN_REQUEST_APPROVE" : "PLAN_REQUEST_REJECT", "Center", request.centerId, {
    newValue: { toPlan: request.toPlan, answer },
  });

  const owners = await systemPrisma.user.findMany({ where: { centerId: request.centerId, role: "OWNER", isActive: true }, select: { id: true } });
  const label = PLANS[request.toPlan as keyof typeof PLANS]?.label ?? request.toPlan;
  void notifyUsers(owners.map((o) => o.id), {
    type: "ADMIN_MESSAGE",
    title: approve ? "Tarif o‘zgartirildi" : "Tarif so‘rovi rad etildi",
    body: approve ? `Markazingiz endi «${label}» tarifida.${answer ? " " + answer : ""}` : `«${label}» tarifiga o‘tish so‘rovi rad etildi.${answer ? " Sabab: " + answer : ""}`,
  }).catch(() => 0);
  return NextResponse.json({ ok: true, status: approve ? "APPROVED" : "REJECTED" });
}
