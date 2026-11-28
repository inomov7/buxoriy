import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { BillingError } from "@/lib/billing";
import { InstallmentError, payPlan } from "@/lib/installments";

type Params = { params: Promise<{ id: string }> };

/** Rejaga to‘lov: { amount, method } — oddiy to‘lov (chek, kassa) yoziladi, qismlarga taqsimlanadi. */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
  try {
    const r = await payPlan(id, Number(b.amount), String(b.method || "CASH"));
    await audit(session.userId, "INSTALLMENT_PAY", "InstallmentPlan", id, { newValue: { paymentId: r.payment.id, amount: r.payment.amount, days: r.days } });
    return NextResponse.json({ ok: true, paymentId: r.payment.id, receiptNumber: r.payment.transactionId, subscriptionUntil: r.subscription.endDate, completed: r.completed });
  } catch (e) {
    if (e instanceof InstallmentError || e instanceof BillingError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}

/** Rejani bekor qilish (eslatmalar to‘xtaydi; qilingan to‘lovlar saqlanadi). */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const r = await prisma.installmentPlan.updateMany({ where: { id, status: "ACTIVE" }, data: { status: "CANCELLED" } });
  if (!r.count) return NextResponse.json({ error: "Faol reja topilmadi" }, { status: 404 });
  await audit(session.userId, "INSTALLMENT_PLAN_CANCEL", "InstallmentPlan", id, {});
  return NextResponse.json({ ok: true });
}
