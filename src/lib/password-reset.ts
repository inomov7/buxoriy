import { createHmac, randomInt, timingSafeEqual } from "crypto";

const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_CODE_ATTEMPTS = 5;

export function newResetCode() {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return { code, hash: hashCode(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) };
}

/** Kod bazada ochiq saqlanmaydi — server siri bilan HMAC. */
export function hashCode(code: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET sozlanmagan");
  return createHmac("sha256", secret).update(code).digest("hex");
}

export function codeMatches(code: string, hash: string): boolean {
  const a = Buffer.from(hashCode(code), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** "+998 90 123 45 67" → "+998901234567" yoki null. */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("998") ? digits.slice(3) : digits;
  return local.length === 9 ? `+998${local}` : null;
}
