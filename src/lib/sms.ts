import { prisma } from "@/lib/db";

/**
 * SMS yuborish — Eskiz.uz (notify.eskiz.uz).
 * Sozlash (.env): ESKIZ_EMAIL, ESKIZ_PASSWORD, ixtiyoriy ESKIZ_FROM (standart: 4546).
 * Eskiz production'da faqat moderatsiyadan o'tgan shablon matnlarni yuboradi.
 * Sozlanmagan bo'lsa, SMS yuborilmaydi va SmsLog'da SKIPPED bo'lib qoladi.
 */
const ESKIZ_BASE = "https://notify.eskiz.uz/api";

export function isSmsConfigured() {
  return Boolean(process.env.ESKIZ_EMAIL && process.env.ESKIZ_PASSWORD);
}

let cachedToken: string | null = null;

async function eskizToken(force = false): Promise<string> {
  if (cachedToken && !force) return cachedToken;
  const form = new FormData();
  form.set("email", process.env.ESKIZ_EMAIL!);
  form.set("password", process.env.ESKIZ_PASSWORD!);
  const res = await fetch(`${ESKIZ_BASE}/auth/login`, { method: "POST", body: form });
  if (!res.ok) throw new Error(`Eskiz login xatosi (${res.status})`);
  const data = (await res.json()) as { data?: { token?: string } };
  if (!data.data?.token) throw new Error("Eskiz token qaytarmadi");
  cachedToken = data.data.token;
  return cachedToken;
}

/** +998 90 123 45 67 → 998901234567 (Eskiz formati). Noto'g'ri bo'lsa null. */
export function normalizeUzPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("998") ? digits.slice(3) : digits;
  return local.length === 9 ? `998${local}` : null;
}

export interface SmsResult {
  status: "SENT" | "FAILED" | "SKIPPED";
  error?: string;
}

async function sendViaEskiz(phone: string, message: string, retry = true): Promise<void> {
  const form = new FormData();
  form.set("mobile_phone", phone);
  form.set("message", message);
  form.set("from", process.env.ESKIZ_FROM || "4546");
  const res = await fetch(`${ESKIZ_BASE}/message/sms/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await eskizToken()}` },
    body: form,
  });
  if (res.status === 401 && retry) {
    await eskizToken(true);
    return sendViaEskiz(phone, message, false);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Eskiz xatosi (${res.status}) ${text.slice(0, 200)}`);
  }
}

/** SMS yuboradi va natijani SmsLog'ga yozadi. Hech qachon exception tashlamaydi. */
export async function sendSms(
  rawPhone: string,
  message: string,
  opts: { purpose: string; sentById?: string | null; centerId?: string | null }
): Promise<SmsResult> {
  const phone = normalizeUzPhone(rawPhone);
  let result: SmsResult;

  if (!phone) {
    result = { status: "FAILED", error: "Telefon raqam noto'g'ri" };
  } else if (!isSmsConfigured()) {
    result = { status: "SKIPPED", error: "SMS provayder sozlanmagan" };
  } else {
    try {
      await sendViaEskiz(phone, message);
      result = { status: "SENT" };
    } catch (e) {
      result = { status: "FAILED", error: e instanceof Error ? e.message : "Noma'lum xato" };
    }
  }

  try {
    await prisma.smsLog.create({
      data: {
        phone: phone ? `+${phone}` : rawPhone,
        // Parollar logda saqlanmasin
        message: message.replace(/(Parol:\s*)\S+/gi, "$1••••••"),
        purpose: opts.purpose,
        status: result.status,
        provider: isSmsConfigured() ? "eskiz" : null,
        error: result.error,
        sentById: opts.sentById ?? null,
        // Cron (markaz tokenisiz) yuborganda — qaysi markazniki ekani aniq ko‘rsatiladi
        ...(opts.centerId ? { centerId: opts.centerId } : {}),
      },
    });
  } catch (e) {
    console.error("SmsLog yozishda xato:", e);
  }
  return result;
}

export function smsStatusLabel(status: SmsResult["status"]) {
  return status === "SENT" ? "sent" : status === "SKIPPED" ? "skipped" : "failed";
}
