import { createHash, timingSafeEqual } from "crypto";
import type { PaymentInvoice, PaymentProvider, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { applyPayment } from "@/lib/billing";
import { notifyUsers } from "@/lib/notify";
import { paymentSettings } from "@/lib/platform-settings";
import { commissionBpsForStudent } from "@/lib/settlement";

/**
 * Onlayn to'lovlar (Click / Payme) uchun umumiy yordamchilar.
 * Merchant platforma egasiniki (bitta, barcha markazlar uchun). Kalitlar Creator panelida
 * kiritiladi (bazada shifrlangan), bo'lmasa env o'zgaruvchilaridan olinadi — src/lib/platform-settings.ts.
 */

export type OnlineProvider = Extract<PaymentProvider, "CLICK" | "PAYME">;

export const PAYME_CHECKOUT = "https://checkout.paycom.uz";
export const PAYME_TEST_CHECKOUT = "https://checkout.test.paycom.uz";

export async function paymeConfig() {
  const s = await paymentSettings();
  const testMode = s.PAYMENT_TEST_MODE === "1";
  // Sinov rejimida Payme sandbox test kalit bilan so'rov yuboradi
  const key = (testMode && s.PAYME_TEST_KEY) || s.PAYME_KEY;
  if (!s.PAYME_MERCHANT_ID || !key) return null;
  return {
    merchantId: s.PAYME_MERCHANT_ID,
    key,
    testMode,
    checkoutUrl: (s.PAYME_CHECKOUT_URL || (testMode ? PAYME_TEST_CHECKOUT : PAYME_CHECKOUT)).replace(/\/+$/, ""),
    ikpuCode: s.PAYME_IKPU_CODE,
    packageCode: s.PAYME_PACKAGE_CODE,
    vatPercent: Number(s.PAYME_VAT_PERCENT || 0),
    returnUrl: s.PAYMENT_RETURN_URL,
  };
}

export async function clickConfig() {
  const s = await paymentSettings();
  if (!s.CLICK_SERVICE_ID || !s.CLICK_MERCHANT_ID || !s.CLICK_SECRET_KEY) return null;
  return {
    serviceId: s.CLICK_SERVICE_ID,
    merchantId: s.CLICK_MERCHANT_ID,
    secretKey: s.CLICK_SECRET_KEY,
    merchantUserId: s.CLICK_MERCHANT_USER_ID,
    returnUrl: s.PAYMENT_RETURN_URL,
  };
}

export async function isProviderConfigured(provider: OnlineProvider) {
  return provider === "PAYME" ? (await paymeConfig()) !== null : (await clickConfig()) !== null;
}

export async function checkoutUrl(invoice: PaymentInvoice): Promise<string> {
  if (invoice.provider === "PAYME") {
    const cfg = await paymeConfig();
    if (!cfg) throw new Error("Payme sozlanmagan");
    const parts = [`m=${cfg.merchantId}`, `ac.order_id=${invoice.orderNumber}`, `a=${invoice.amount * 100}`, "l=uz"];
    if (cfg.returnUrl) parts.push(`c=${cfg.returnUrl}`);
    return `${cfg.checkoutUrl}/${Buffer.from(parts.join(";")).toString("base64")}`;
  }

  const cfg = await clickConfig();
  if (!cfg) throw new Error("Click sozlanmagan");
  const url = new URL("https://my.click.uz/services/pay");
  url.searchParams.set("service_id", cfg.serviceId);
  url.searchParams.set("merchant_id", cfg.merchantId);
  if (cfg.merchantUserId) url.searchParams.set("merchant_user_id", cfg.merchantUserId);
  url.searchParams.set("amount", String(invoice.amount));
  url.searchParams.set("transaction_param", String(invoice.orderNumber));
  if (cfg.returnUrl) url.searchParams.set("return_url", cfg.returnUrl);
  return url.toString();
}

/** Provayder yuborgan buyurtma raqami bo'yicha hisob (faqat shu provayderniki). */
export async function findInvoiceByOrder(provider: OnlineProvider, orderId: unknown) {
  const raw = typeof orderId === "number" ? String(orderId) : typeof orderId === "string" ? orderId.trim() : "";
  if (!/^\d{1,9}$/.test(raw)) return null;
  const invoice = await prisma.paymentInvoice.findUnique({ where: { orderNumber: Number(raw) } });
  return invoice?.provider === provider ? invoice : null;
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function md5(value: string) {
  return createHash("md5").update(value).digest("hex");
}

/**
 * Hisobni to'langan deb belgilaydi va abonementni uzaytiradi — bitta DB tranzaksiyasida.
 * Hisob faqat PENDING holatdan va shu provayder tranzaksiyasi bilan "egallanadi", shuning uchun
 * takroriy yoki parallel so'rovlar abonementni ikki marta uzaytira olmaydi.
 * Shu chaqiruv to'lovni qayd etgan bo'lsa `true` qaytaradi.
 */
export async function payInvoice(
  invoice: PaymentInvoice,
  where: Prisma.PaymentInvoiceWhereInput,
  data: Prisma.PaymentInvoiceUpdateManyMutationInput
): Promise<boolean> {
  // Komissiya to'lov paytidagi stavka bilan qayd etiladi (markazga hisob-kitob uchun)
  const commissionBps = await commissionBpsForStudent(invoice.studentId);
  const result = await prisma.$transaction(async (tx) => {
    const claimed = await tx.paymentInvoice.updateMany({
      where: { ...where, id: invoice.id, status: "PENDING", providerTransId: invoice.providerTransId },
      data: { ...data, status: "PAID", commissionBps },
    });
    if (claimed.count === 0) return null;

    const res = await applyPayment(tx, {
      studentId: invoice.studentId,
      courseId: invoice.courseId,
      amount: invoice.amount,
      method: invoice.provider,
      months: invoice.months,
      transactionId: invoice.providerTransId ?? undefined,
      note: `Onlayn to'lov, buyurtma #${invoice.orderNumber}`,
    });
    await tx.paymentInvoice.update({ where: { id: invoice.id }, data: { paymentId: res.payment.id } });
    return res;
  });
  if (!result) return false;

  const { payment, subscription, student, course } = result;
  const via = invoice.provider === "PAYME" ? "Payme" : "Click";
  void notifyUsers([student.user.id], {
    type: "PAYMENT",
    title: "To'lov qabul qilindi",
    body: `${course.name}: ${payment.amount.toLocaleString("ru-RU")} so'm (${via}). Abonement ${subscription.endDate.toLocaleDateString("ru-RU")} gacha.`,
    data: { screen: "payment" },
  }).catch((e) => console.error("Online payment notify error:", e));
  return true;
}
