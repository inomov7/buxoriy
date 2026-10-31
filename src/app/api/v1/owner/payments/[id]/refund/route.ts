import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";

type Params = { params: Promise<{ id: string }> };

/**
 * To‘lovni qaytarish (yoki xato kiritilganini bekor qilish): { reason, shortenSubscription?: boolean }.
 * To‘lov "REFUNDED" bo‘ladi (moliya va tushumdan chiqadi). Abonement shu to‘lovga to‘g‘ri keladigan
 * kunlarga qisqartiriladi: summa / kurs narxi × abonement kunlari.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const payment = await prisma.payment.findUnique({
    where: { id },
    include: { course: { select: { name: true, price: true, subscriptionDays: true } }, student: { select: { userId: true } } },
  });
  if (!payment) return NextResponse.json({ error: "To‘lov topilmadi" }, { status: 404 });
  if (payment.status !== "SUCCESS" && payment.status !== "PARTIAL") {
    return NextResponse.json({ error: "Faqat qabul qilingan to‘lovni qaytarish mumkin" }, { status: 400 });
  }
  const body = await req.json().catch(() => ({}));
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  if (reason.length < 3) return NextResponse.json({ error: "Qaytarish sababini yozing" }, { status: 400 });

  const days =
    body.shortenSubscription === false || !payment.course.price
      ? 0
      : Math.round((payment.amount / payment.course.price) * payment.course.subscriptionDays);

  const sub =
    days > 0
      ? await prisma.subscription.findFirst({
          where: { studentId: payment.studentId, courseId: payment.courseId, status: { in: ["ACTIVE", "EXPIRED", "FROZEN"] } },
          orderBy: { endDate: "desc" },
        })
      : null;
  const now = new Date();
  const newEnd = sub ? new Date(sub.endDate.getTime() - days * 86_400_000) : null;

  await prisma.$transaction([
    prisma.payment.update({
      where: { id },
      data: { status: "REFUNDED", refundedAt: now, refundReason: reason, refundedById: session.userId },
    }),
    ...(sub && newEnd
      ? [
          prisma.subscription.update({
            where: { id: sub.id },
            data: { endDate: newEnd, ...(newEnd < now && sub.status === "ACTIVE" ? { status: "EXPIRED" as const } : {}) },
          }),
        ]
      : []),
  ]);

  await audit(session.userId, "PAYMENT_REFUND", "Payment", id, {
    oldValue: { status: payment.status, amount: payment.amount, subscriptionUntil: sub?.endDate },
    newValue: { status: "REFUNDED", reason, shortenedDays: sub ? days : 0, subscriptionUntil: newEnd },
  });
  void notifyUsers([payment.student.userId], {
    type: "PAYMENT",
    title: "To‘lov qaytarildi",
    body: `${payment.course.name}: ${payment.amount.toLocaleString("ru-RU")} so‘m qaytarildi.${newEnd ? ` Abonement ${newEnd.toLocaleDateString("ru-RU")} gacha.` : ""}`,
    data: { screen: "payment" },
  }).catch(() => 0);
  return NextResponse.json({ ok: true, shortenedDays: sub ? days : 0, subscriptionUntil: newEnd });
}
