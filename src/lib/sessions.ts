import { prisma } from "@/lib/db";
import { getCenterSettings } from "@/lib/center";
import { currentCenterId, DEFAULT_CENTER_ID } from "@/lib/tenant";
import { clientIp } from "@/lib/rate-limit";
import type { JWTPayload } from "@/lib/jwt";

/** Token muddati bilan bir xil (jwt.ts: 7d). */
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Tekshiruv natijasi shuncha vaqt xotirada turadi — har so'rovda bazaga bormaslik uchun. */
const CHECK_CACHE_MS = 15_000;
/** lastSeenAt shuncha vaqtda bir martadan ko'p yangilanmaydi. */
const TOUCH_EVERY_MS = 60_000;

export type SessionChannel = "web" | "mobile";
export type RevokeReason = "logout" | "admin" | "limit" | "password" | "blocked" | "self" | "idle";

export const REVOKE_REASON_LABELS: Record<RevokeReason, string> = {
  logout: "Foydalanuvchi o'zi chiqdi",
  admin: "Administrator tugatdi",
  limit: "Sessiyalar chegarasi",
  password: "Parol o'zgardi",
  blocked: "Hisob bloklandi",
  self: "Boshqa qurilmadan tugatildi",
  idle: "Uzoq vaqt faollik yo'q",
};

export class SessionLimitError extends Error {}

// ---------- Siyosat (CenterSettings) ----------

type Policy = {
  maxSessionsOwner: number;
  maxSessionsTeacher: number;
  maxSessionsOperator: number;
  maxSessionsStudent: number;
  sessionLimitMode: string;
  sessionIdleDays: number;
};

// Har bir markazning o‘z siyosati
const policyCache = new Map<string, { value: Policy; at: number }>();

export async function getSessionPolicy(centerId?: string | null): Promise<Policy> {
  const key = (centerId === undefined ? await currentCenterId() : centerId) ?? DEFAULT_CENTER_ID;
  const cached = policyCache.get(key);
  if (cached && Date.now() - cached.at < 30_000) return cached.value;
  const s = await getCenterSettings(key);
  const value: Policy = {
    maxSessionsOwner: s.maxSessionsOwner,
    maxSessionsTeacher: s.maxSessionsTeacher,
    maxSessionsOperator: s.maxSessionsOperator,
    maxSessionsStudent: s.maxSessionsStudent,
    sessionLimitMode: s.sessionLimitMode,
    sessionIdleDays: s.sessionIdleDays,
  };
  policyCache.set(key, { value, at: Date.now() });
  return value;
}

export function invalidateSessionPolicy() {
  policyCache.clear();
}

export function roleLimit(policy: Policy, role: string): number {
  switch (role) {
    case "OWNER":
      return policy.maxSessionsOwner;
    case "TEACHER":
      return policy.maxSessionsTeacher;
    case "CALL_CENTER":
      return policy.maxSessionsOperator;
    default:
      return policy.maxSessionsStudent;
  }
}

function idleCutoff(policy: Policy): Date | null {
  return policy.sessionIdleDays > 0 ? new Date(Date.now() - policy.sessionIdleDays * 86_400_000) : null;
}

/** Faol sessiyalar sharti: bekor qilinmagan, muddati o'tmagan va uzoq vaqt jim turmagan. */
export async function activeSessionWhere(centerId?: string | null) {
  const cutoff = idleCutoff(await getSessionPolicy(centerId));
  return {
    revokedAt: null,
    expiresAt: { gt: new Date() },
    ...(cutoff ? { lastSeenAt: { gt: cutoff } } : {}),
  };
}

// ---------- Qurilma nomi ----------

export function describeDevice(userAgent: string | null, channel: SessionChannel, hint?: string | null): string {
  const cleanHint = hint?.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60);
  if (cleanHint) return channel === "mobile" ? `Mobil ilova · ${cleanHint}` : cleanHint;
  const ua = userAgent ?? "";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /YaBrowser/.test(ua)
        ? "Yandex"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Firefox\//.test(ua)
            ? "Firefox"
            : /Safari\//.test(ua)
              ? "Safari"
              : null;
  if (channel === "mobile") return os ? `Mobil ilova · ${os}` : "Mobil ilova";
  return [browser, os].filter(Boolean).join(" · ") || "Brauzer";
}

// ---------- Ochish / tekshirish / tugatish ----------

/**
 * Muvaffaqiyatli logindan keyin sessiya ochadi. Chegara to'lgan bo'lsa siyosatga ko'ra
 * eng eski sessiya(lar) tugatiladi yoki SessionLimitError tashlanadi.
 */
export async function openSession(
  user: { id: string; role: string; maxSessions: number | null; centerId: string | null },
  req: Request,
  channel: SessionChannel
): Promise<string> {
  // Login paytida token hali yo‘q — siyosat foydalanuvchining o‘z markazidan olinadi
  const policy = await getSessionPolicy(user.centerId);
  const limit = user.maxSessions ?? roleLimit(policy, user.role);

  if (limit > 0) {
    const active = await prisma.userSession.findMany({
      where: { userId: user.id, ...(await activeSessionWhere(user.centerId)) },
      orderBy: { lastSeenAt: "asc" },
      select: { id: true },
    });
    if (active.length >= limit) {
      if (policy.sessionLimitMode === "BLOCK_NEW") {
        throw new SessionLimitError(
          `Bu login bilan ${active.length} ta qurilmada kirilgan (ruxsat: ${limit} ta). ` +
            "Avval boshqa qurilmadan chiqing yoki administratorga murojaat qiling."
        );
      }
      const excess = active.slice(0, active.length - limit + 1).map((s) => s.id);
      await revokeSessions(excess, "limit", null);
    }
  }

  const userAgent = req.headers.get("user-agent")?.slice(0, 300) ?? null;
  const ip = clientIp(req);
  const session = await prisma.userSession.create({
    data: {
      userId: user.id,
      channel,
      userAgent,
      ip: ip === "unknown" ? null : ip,
      device: describeDevice(userAgent, channel, req.headers.get("x-device-name")),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
    select: { id: true },
  });
  return session.id;
}

const checkCache = new Map<string, { ok: boolean; at: number; touchedAt: number }>();

/** Token sessiyasi hali faolmi. Eski (sessiyasiz) tokenlar qabul qilinmaydi. */
export async function isSessionActive(payload: JWTPayload): Promise<boolean> {
  const sid = payload.sid;
  if (!sid) return false;
  const now = Date.now();
  const cached = checkCache.get(sid);
  if (cached && now - cached.at < CHECK_CACHE_MS) return cached.ok;

  const s = await prisma.userSession.findUnique({
    where: { id: sid },
    select: {
      userId: true,
      revokedAt: true,
      expiresAt: true,
      lastSeenAt: true,
      user: { select: { isActive: true } },
    },
  });
  let ok = Boolean(s && s.userId === payload.userId && !s.revokedAt && s.expiresAt.getTime() > now && s.user.isActive);

  if (ok && s) {
    const cutoff = idleCutoff(await getSessionPolicy());
    if (cutoff && s.lastSeenAt < cutoff) {
      ok = false;
      await revokeSessions([sid], "idle", null);
    }
  }

  let touchedAt = cached?.touchedAt ?? 0;
  if (ok && now - touchedAt > TOUCH_EVERY_MS) {
    touchedAt = now;
    prisma.userSession.update({ where: { id: sid }, data: { lastSeenAt: new Date(now) } }).catch(() => {});
  }
  checkCache.set(sid, { ok, at: now, touchedAt });
  if (checkCache.size > 5000) {
    // Eski yozuvlarni tozalash — xotira cheksiz o'smasin
    for (const [key, value] of checkCache) if (now - value.at > CHECK_CACHE_MS) checkCache.delete(key);
  }
  return ok;
}

export async function revokeSessions(ids: string[], reason: RevokeReason, byId: string | null) {
  if (ids.length === 0) return 0;
  const res = await prisma.userSession.updateMany({
    where: { id: { in: ids }, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason, revokedById: byId },
  });
  for (const id of ids) checkCache.delete(id);
  return res.count;
}

/** Foydalanuvchining barcha faol sessiyalarini tugatadi (exceptId — joriy sessiyani qoldirish uchun). */
export async function revokeUserSessions(
  userId: string,
  reason: RevokeReason,
  byId: string | null,
  exceptId?: string
) {
  const ids = await prisma.userSession.findMany({
    where: { userId, revokedAt: null, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true },
  });
  return revokeSessions(
    ids.map((s) => s.id),
    reason,
    byId
  );
}

/**
 * Kim kimning sessiyalarini boshqara oladi:
 * har kim — o'zinikini; direktor — hammanikini; operator — o'qituvchi va o'quvchilarnikini.
 */
export function canManageSessionsOf(actor: JWTPayload, target: { id: string; role: string }) {
  if (actor.userId === target.id) return true;
  if (actor.role === "OWNER") return true;
  if (actor.role === "CALL_CENTER") return target.role === "TEACHER" || target.role === "STUDENT";
  return false;
}

/** Operator ko'ra oladigan rollar (ro'yxat filtri uchun). */
export function manageableRoles(actor: JWTPayload): string[] | null {
  if (actor.role === "OWNER") return null; // hammasi
  if (actor.role === "CALL_CENTER") return ["TEACHER", "STUDENT"];
  return [];
}
