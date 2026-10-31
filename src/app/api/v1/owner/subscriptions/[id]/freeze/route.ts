import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { MAX_FREEZE_DAYS, unfreezeSubscription } from "@/lib/subscriptions";

type Params = { params: Promise<{ id: string }> };

async function load(id: string) {
  return prisma.subscription.findUnique({ where: { id }, include: { student: { select: { userId: true } }, course: { select: { name: true } } } });
}

/** Muzlatish: { days?: 1–90 (bo‘sh — qo‘lda ochilguncha), reason }. Kunlar sanalmaydi, qarz va eslatma to‘xtaydi. */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const sub = await load(id);
  if (!sub) return NextResponse.json({ error: "Abonement topilmadi" }, { status: 404 });
  if (sub.status === "FROZEN") return NextResponse.json({ error: "Abonement allaqachon muzlatilgan" }, { status: 409 });
  if (sub.status === "CANCELLED") return NextResponse.json({ error: "Bekor qilingan abonementni muzlatib bo‘lmaydi" }, { status: 400 });
  const now = new Date();
  if (sub.endDate < now) return NextResponse.json({ error: "Muddati tugagan abonementni muzlatib bo‘lmaydi — avval to‘lov qiling" }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : "";
  if (reason.length < 3) return NextResponse.json({ error: "Sababini yozing (masalan, kasallik)" }, { status: 400 });
  let frozenUntil: Date | null = null;
  if (body.days !== undefined && body.days !== null && body.days !== "") {
    const days = Math.round(Number(body.days));
    if (!Number.isInteger(days) || days < 1 || days > MAX_FREEZE_DAYS) {
      return NextResponse.json({ error: `Muddat 1–${MAX_FREEZE_DAYS} kun` }, { status: 400 });
    }
    frozenUntil = new Date(now.getTime() + days * 86_400_000);
  }
  await prisma.subscription.update({ where: { id }, data: { status: "FROZEN", frozenAt: now, frozenUntil, freezeReason: reason } });
  await audit(session.userId, "SUBSCRIPTION_FREEZE", "Subscription", id, { newValue: { reason, frozenUntil } });
  void notifyUsers([sub.student.userId], {
    type: "SUBSCRIPTION",
    title: "Abonement muzlatildi",
    body: `${sub.course.name}: ${frozenUntil ? `${frozenUntil.toLocaleDateString("ru-RU")} gacha` : "qayta ochilguncha"} kunlar sanalmaydi.`,
    data: { screen: "payment" },
  }).catch(() => 0);
  return NextResponse.json({ ok: true, frozenUntil });
}

/** Ochish: muzlatilgan kunlar tugash sanasiga qo‘shiladi. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const sub = await load(id);
  if (!sub) return NextResponse.json({ error: "Abonement topilmadi" }, { status: 404 });
  if (sub.status !== "FROZEN") return NextResponse.json({ error: "Abonement muzlatilmagan" }, { status: 400 });
  const { updated, frozenDays } = await unfreezeSubscription(sub);
  await audit(session.userId, "SUBSCRIPTION_UNFREEZE", "Subscription", id, { newValue: { frozenDays, endDate: updated.endDate } });
  void notifyUsers([sub.student.userId], {
    type: "SUBSCRIPTION",
    title: "Abonement qayta faollashdi",
    body: `${sub.course.name}: ${frozenDays} kun qo‘shildi, abonement ${updated.endDate.toLocaleDateString("ru-RU")} gacha.`,
    data: { screen: "payment" },
  }).catch(() => 0);
  return NextResponse.json({ ok: true, frozenDays, endDate: updated.endDate });
}
