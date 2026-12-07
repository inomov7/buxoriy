import { SignJWT, jwtVerify } from "jose";
import type { User } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { codeMatches, MAX_CODE_ATTEMPTS, newResetCode } from "@/lib/password-reset";
import { isSmsConfigured, sendSms } from "@/lib/sms";
import { isTelegramConfigured, telegramChats, sendTelegram } from "@/lib/telegram";
import { requireAppSecret } from "@/lib/app-secret";

/**
 * Ikki bosqichli kirish: parol to‘g‘ri bo‘lgach 6 xonali kod Telegram (ulangan bo‘lsa) yoki SMS orqali yuboriladi.
 * Login javobi kod o‘rniga qisqa muddatli `otpToken` beradi — kod tasdiqlangandagina sessiya ochiladi.
 */
export type OtpChannel = "telegram" | "sms" | "dev";

const secret = () => new TextEncoder().encode(requireAppSecret());

/** Kod yetkazish mumkin bo‘lgan kanal (yo‘q bo‘lsa 2FA yoqib bo‘lmaydi). */
export async function otpChannel(userId: string): Promise<OtpChannel | null> {
  if (isTelegramConfigured() && (await telegramChats([userId])).size > 0) return "telegram";
  if (isSmsConfigured()) return "sms";
  // Ishlab chiqish: SMS_DRY_RUN=1 bo‘lsa kod server logiga yoziladi
  if (process.env.SMS_DRY_RUN === "1" && process.env.NODE_ENV !== "production") return "dev";
  return null;
}

export async function issueOtp(user: Pick<User, "id" | "phone">): Promise<{ otpToken: string; channel: OtpChannel } | null> {
  const channel = await otpChannel(user.id);
  if (!channel) return null;
  await systemPrisma.twoFactorCode.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
  const { code, hash, expiresAt } = newResetCode();
  const row = await systemPrisma.twoFactorCode.create({ data: { userId: user.id, codeHash: hash, expiresAt } });
  const text = `Kirish kodi: ${code}. Kod 10 daqiqa amal qiladi. Uni hech kimga bermang.`;
  if (channel === "telegram") {
    const chatId = (await telegramChats([user.id])).get(user.id);
    if (chatId) await sendTelegram(chatId, `🔐 ${text}`);
  } else if (channel === "sms") {
    await sendSms(user.phone, `Alif Edu: ${text}`, { purpose: "two_factor" });
  } else {
    console.log(`[2FA_DRY_RUN] ${user.phone}: ${code}`);
  }
  const otpToken = await new SignJWT({ uid: user.id, cid: row.id, purpose: "2fa" })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("10m")
    .sign(secret());
  return { otpToken, channel };
}

/** Kodni tekshiradi: to‘g‘ri bo‘lsa foydalanuvchi id, aks holda xato matni. */
export async function verifyOtp(otpToken: string, code: string): Promise<{ userId: string } | { error: string }> {
  let payload: { uid?: string; cid?: string; purpose?: string };
  try {
    payload = (await jwtVerify(otpToken, secret())).payload as typeof payload;
  } catch {
    return { error: "Kod muddati o‘tdi. Qaytadan kiring" };
  }
  if (payload.purpose !== "2fa" || !payload.uid || !payload.cid) return { error: "So‘rov noto‘g‘ri" };
  const row = await systemPrisma.twoFactorCode.findUnique({ where: { id: payload.cid } });
  if (!row || row.userId !== payload.uid || row.usedAt || row.expiresAt < new Date() || row.attempts >= MAX_CODE_ATTEMPTS) {
    return { error: "Kod muddati o‘tdi. Qaytadan kiring" };
  }
  if (!codeMatches(code.replace(/\D/g, ""), row.codeHash)) {
    const attempts = row.attempts + 1;
    await systemPrisma.twoFactorCode.update({
      where: { id: row.id },
      data: { attempts, ...(attempts >= MAX_CODE_ATTEMPTS ? { usedAt: new Date() } : {}) },
    });
    const left = MAX_CODE_ATTEMPTS - attempts;
    return { error: left > 0 ? `Kod noto‘g‘ri. Yana ${left} ta urinish` : "Urinishlar tugadi. Qaytadan kiring" };
  }
  await systemPrisma.twoFactorCode.update({ where: { id: row.id }, data: { usedAt: new Date() } });
  return { userId: row.userId };
}
