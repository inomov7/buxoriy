import { SignJWT, jwtVerify } from "jose";
import { appSecret } from "@/lib/app-secret";

/**
 * Faqat JWT imzolash/tekshirish — bazaga murojaat qilmaydi, shuning uchun
 * middleware (edge) ham ishlata oladi. Sessiya bekor qilinganini tekshirish: `@/lib/auth`.
 */
let cachedSecret: Uint8Array | null = null;

// Resolved lazily so `next build` works without secrets, but any request
// fails loudly instead of signing tokens with a guessable fallback.
function getJwtSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  const secret = appSecret();
  if (!secret) {
    throw new Error("JWT_SECRET kamida 32 belgidan iborat bo'lishi shart (.env)");
  }
  cachedSecret = new TextEncoder().encode(secret);
  return cachedSecret;
}

export interface JWTPayload {
  userId: string;
  phone: string;
  role: string;
  firstName: string;
  lastName: string;
  /** User.sessionVersion — mos kelmasa token bekor qilingan hisoblanadi */
  sv?: number;
  /** UserSession.id — admin sessiyani tugatsa token ishlamay qoladi */
  sid?: string;
  /** O‘quv markazi (CREATOR uchun null) — barcha so‘rovlar shu markaz bilan cheklanadi */
  centerId?: string | null;
}

export async function createToken(payload: JWTPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifyToken(token: string): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), { algorithms: ["HS256"] });
    return payload as unknown as JWTPayload;
  } catch {
    return null;
  }
}
