import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";

let cachedSecret: Uint8Array | null = null;

// Resolved lazily so `next build` works without secrets, but any request
// fails loudly instead of signing tokens with a guessable fallback.
function getJwtSecret(): Uint8Array {
  if (cachedSecret) return cachedSecret;
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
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
    const { payload } = await jwtVerify(token, getJwtSecret());
    return payload as unknown as JWTPayload;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<JWTPayload | null> {
  // 1. Check Authorization: Bearer <token> header (mobile apps, API clients)
  try {
    const headerStore = await headers();
    const authHeader = headerStore.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      if (token) {
        const payload = await verifyToken(token);
        if (payload) return payload;
      }
    }
  } catch (_) {}

  // 2. Check auth-token cookie (web browser sessions)
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("auth-token")?.value;
    if (token) {
      return verifyToken(token);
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
