import { cookies, headers } from "next/headers";
import { verifyToken, type JWTPayload } from "@/lib/jwt";
import { isSessionActive } from "@/lib/sessions";
import { currentCenterId, isCenterActive } from "@/lib/tenant";

export { createToken, verifyToken } from "@/lib/jwt";
export type { JWTPayload } from "@/lib/jwt";

/** Token imzosi to'g'ri va sessiyasi admin tomonidan tugatilmagan bo'lsa — foydalanuvchi. */
async function resolve(token: string): Promise<JWTPayload | null> {
  const payload = await verifyToken(token);
  if (!payload) return null;
  if (!(await isSessionActive(payload))) return null;
  // Creator to‘xtatgan markazning barcha loginlari (eski tokenlar ham) ishlamaydi
  const centerId = payload.role === "CREATOR" ? null : payload.centerId ?? (await currentCenterId());
  return (await isCenterActive(centerId)) ? payload : null;
}

export async function getSession(): Promise<JWTPayload | null> {
  // 1. Check Authorization: Bearer <token> header (mobile apps, API clients)
  try {
    const headerStore = await headers();
    const authHeader = headerStore.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      if (token) {
        const payload = await resolve(token);
        if (payload) return payload;
      }
    }
  } catch (_) {}

  // 2. Check auth-token cookie (web browser sessions)
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth-token")?.value;
    if (token) {
      return resolve(token);
    }
  } catch (_) {}

  return null;
}

export async function requireAuth(): Promise<JWTPayload> {
  const session = await getSession();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return session;
}

export async function requireRole(roles: string[]): Promise<JWTPayload> {
  const session = await requireAuth();
  if (!roles.includes(session.role)) {
    throw new Error("Forbidden");
  }
  return session;
}

// Hash password using Web Crypto API (edge-compatible)
export async function hashPassword(password: string): Promise<string> {
  // Use bcryptjs for password hashing (imported dynamically to avoid edge issues)
  const bcrypt = await import("bcryptjs");
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hashedPassword: string
): Promise<boolean> {
  const bcrypt = await import("bcryptjs");
  return bcrypt.compare(password, hashedPassword);
}
