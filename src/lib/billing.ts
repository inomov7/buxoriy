import { randomBytes } from "crypto";
import type { PaymentProvider, Prisma } from "@prisma/client";
import { prisma, type TxClient } from "@/lib/db";
import { resolvePaymentAttribution } from "@/lib/attribution";
import { queueConversion } from "@/lib/meta-conversions";

export class BillingError extends Error {}

const PROVIDERS: Record<string, PaymentProvider> = {
  CASH: "CASH",
  CLICK: "CLICK",
  PAYME: "PAYME",
  BANK_TRANSFER: "BANK_CARD",
  BANK_CARD: "BANK_CARD",
  UZUM: "OTHER",
  OTHER: "OTHER",
};

function receiptNumber() {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `PAY-${ymd}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export interface PaymentInput {
  studentId: string;
  courseId: string;
  amount: number;
  method: string;
  months?: number;
  note?: string | null;
  /** Provayder tranzaksiya raqami (Click/Payme); berilmasa — kassa cheki raqami */
  transactionId?: string;
  /** Qaysi guruh (ustoz) uchun to‘lov; berilmasa — o‘quvchining shu kursdagi guruhi */
  groupId?: string | null;
  /** Abonement necha kunga uzayadi (bo‘lib to‘lashda — to‘langan ulushga mutanosib); berilmasa — months × kurs kunlari */
  days?: number;
}

/**
 * To'lovni qayd etadi va abonementni uzaytiradi (bitta tranzaksiyada).
 * Faol abonement bo'lsa — tugash sanasidan, aks holda bugundan boshlab
 * `months × course.subscriptionDays` kunga.
 */
export type PaymentResult = Awaited<ReturnType<typeof applyPayment>>;

/**
 * `inTx` — shu tranzaksiya ichida qo‘shimcha yozuvlar (masalan, bo‘lib to‘lash qismlari):
 * ular xato bersa, to‘lov ham yozilmaydi.
 */
export async function recordPayment(input: PaymentInput, opts: { inTx?: (tx: TxClient, r: PaymentResult) => Promise<void> } = {}) {
  return prisma.$transaction(async (tx) => {
    const r = await applyPayment(tx, input);
    await opts.inTx?.(tx, r);
    return r;
  });
}

/** `recordPayment` mantig'i — chaqiruvchining tranzaksiyasi ichida (onlayn to'lovlar uchun). */
export async function applyPayment(tx: TxClient, input: PaymentInput) {
  const amount = Math.round(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    throw new BillingError("To'lov summasi noto'g'ri");
  }
  const months = Math.min(Math.max(Math.round(input.months ?? 1), 1), 12);
  const provider = PROVIDERS[input.method] ?? "CASH";

  const student = await tx.student.findUnique({
    where: { id: input.studentId },
    include: { user: { select: { id: true, firstName: true, lastName: true, isActive: true } } },
  });
  if (!student || !student.user.isActive) throw new BillingError("O'quvchi topilmadi");

  const course = await tx.course.findUnique({ where: { id: input.courseId } });
  if (!course) throw new BillingError("Kurs topilmadi");

  // To‘lov paytidagi guruh/ustoz va lidni olib kelgan operator — keyin o‘zgarmaydi
  const attribution = await resolvePaymentAttribution(tx, student.id, course.id, input.groupId);
  if ("error" in attribution) throw new BillingError(attribution.error);

  const now = new Date();
  const payment = await tx.payment.create({
    data: {
      studentId: student.id,
      courseId: course.id,
      groupId: attribution.groupId,
      teacherId: attribution.teacherId,
      salesOperatorId: attribution.salesOperatorId,
      amount,
      provider,
      status: "SUCCESS",
      paidAt: now,
      transactionId: input.transactionId?.slice(0, 100) || receiptNumber(),
      note: input.note?.slice(0, 500) || null,
    },
  });

  const current = await tx.subscription.findFirst({
    where: { studentId: student.id, courseId: course.id, status: "ACTIVE", endDate: { gt: now } },
    orderBy: { endDate: "desc" },
  });
  const days = input.days !== undefined ? Math.max(0, Math.round(input.days)) : months * (course.subscriptionDays || 30);
  const base = current ? current.endDate : now;
  const endDate = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);

  const subscription = current
    ? await tx.subscription.update({ where: { id: current.id }, data: { endDate } })
    : await tx.subscription.create({
        data: { studentId: student.id, courseId: course.id, startDate: now, endDate, status: "ACTIVE" },
      });

  // Muddati o'tgan eski abonementlarni yopamiz
  await tx.subscription.updateMany({
    where: {
      studentId: student.id,
      courseId: course.id,
      status: "ACTIVE",
      endDate: { lte: now },
      id: { not: subscription.id },
    },
    data: { status: "EXPIRED" },
  });

  // To‘lov qilgan lid — sifatli (operator boshqacha baholamagan bo‘lsa)
  if (attribution.leadId) {
    const auto = await tx.lead.updateMany({
      where: { id: attribution.leadId, quality: "UNRATED" },
      data: { quality: "QUALIFIED", qualityReason: "To‘lov qildi", qualityAt: now },
    });
    // Meta'ga "Purchase" (summa bilan) — shu tranzaksiyada: to‘lov bekor bo‘lsa hodisa ham yo‘q
    await queueConversion(attribution.leadId, auto.count ? ["QUALIFIED", "PURCHASE"] : ["PURCHASE"], { at: now, value: amount, db: tx });
  }

  return { payment, subscription, student, course };
}
