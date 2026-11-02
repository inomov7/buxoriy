import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { parentUsersOf } from "@/lib/parents";
import { receiptPdf } from "@/lib/pdf";
import { sendSms } from "@/lib/sms";
import { sendTelegramDocument, telegramChats } from "@/lib/telegram";

type Params = { params: Promise<{ paymentId: string }> };

const METHOD: Record<string, string> = { CASH: "Naqd", CLICK: "Click", PAYME: "Payme", BANK_CARD: "Bank kartasi", OTHER: "Boshqa" };

async function build(paymentId: string) {
  const p = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      course: { select: { name: true } },
      student: { select: { id: true, userId: true, parentPhone: true, user: { select: { firstName: true, lastName: true, phone: true } } } },
      operator: { select: { user: { select: { firstName: true, lastName: true } } } },
    },
  });
  if (!p) return null;
  const s = await getCenterSettings();
  const receipt = p.transactionId || `PAY-${p.id.slice(-6).toUpperCase()}`;
  const bytes = await receiptPdf({
    centerName: s.centerName,
    centerPhone: s.phone,
    receipt,
    student: `${p.student.user.firstName} ${p.student.user.lastName}`.trim(),
    course: p.course.name,
    amount: p.amount,
    method: METHOD[p.provider] ?? p.provider,
    paidAt: p.paidAt ?? p.createdAt,
    note: p.note,
    cashier: p.operator ? `${p.operator.user.firstName} ${p.operator.user.lastName}`.trim() : null,
    refunded: p.status === "REFUNDED",
  });
  return { p, s, receipt, bytes };
}

/** Chek PDF (chop etish uchun). */
export async function GET(_req: NextRequest, { params }: Params) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const r = await build((await params).paymentId);
  if (!r) return NextResponse.json({ error: "To‘lov topilmadi" }, { status: 404 });
  return new NextResponse(Buffer.from(r.bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="chek-${r.receipt}.pdf"` },
  });
}

/** Chekni yuborish: o‘quvchi va ota-onaga Telegram'da PDF; { sms: true } — SMS'da qisqa matn. */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const r = await build((await params).paymentId);
  if (!r) return NextResponse.json({ error: "To‘lov topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const parents = (await parentUsersOf([r.p.student.id])).get(r.p.student.id) ?? [];
  const chats = await telegramChats([r.p.student.userId, ...parents]);
  let telegram = 0;
  for (const chatId of chats.values()) {
    try {
      await sendTelegramDocument(chatId, `chek-${r.receipt}.pdf`, r.bytes, `${r.s.centerName}: to‘lov cheki ${r.receipt}`);
      telegram++;
    } catch {
      // bot ulanmagan yoki chat bloklangan — keyingisiga
    }
  }
  let sms: string | null = null;
  if (body.sms === true) {
    const res = await sendSms(
      r.p.student.parentPhone ?? r.p.student.user.phone,
      `${r.s.centerName}: ${r.p.course.name} uchun ${r.p.amount.toLocaleString("ru-RU")} so'm qabul qilindi. Chek: ${r.receipt}`,
      { purpose: "receipt", sentById: session.userId }
    );
    sms = res.status;
  }
  await audit(session.userId, "RECEIPT_SEND", "Payment", r.p.id, { newValue: { telegram, sms } });
  return NextResponse.json({ telegram, sms });
}
