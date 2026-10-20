import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import {
  activeSessionWhere,
  canManageSessionsOf,
  getSessionPolicy,
  revokeSessions,
  revokeUserSessions,
  roleLimit,
} from "@/lib/sessions";

type Params = { params: Promise<{ userId: string }> };

async function loadTarget(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, firstName: true, lastName: true, phone: true, maxSessions: true },
  });
}

/** Foydalanuvchining faol sessiyalari va amaldagi chegarasi. */
export async function GET(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER", "TEACHER"]);
  if (error) return error;
  const { userId } = await params;
  const target = await loadTarget(userId);
  if (!target) return NextResponse.json({ error: "Foydalanuvchi topilmadi" }, { status: 404 });
  if (!canManageSessionsOf(session, target)) return forbidden();

  const policy = await getSessionPolicy();
  const sessions = await prisma.userSession.findMany({
    where: { userId, ...(await activeSessionWhere()) },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, channel: true, device: true, ip: true, createdAt: true, lastSeenAt: true },
  });
  return NextResponse.json({
    user: target,
    limit: target.maxSessions ?? roleLimit(policy, target.role),
    roleLimit: roleLimit(policy, target.role),
    limitIsCustom: target.maxSessions !== null,
    currentSessionId: session.sid ?? null,
    sessions,
  });
}

/**
 * Shaxsiy chegara: { maxSessions: 1..20 } yoki { maxSessions: null } — rol bo'yicha umumiy qoida.
 * Faqat direktor va operator (o'z hisobidan tashqari) o'zgartira oladi.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const { userId } = await params;
  const target = await loadTarget(userId);
  if (!target) return NextResponse.json({ error: "Foydalanuvchi topilmadi" }, { status: 404 });
  if (!canManageSessionsOf(session, target) || (target.id === session.userId && session.role !== "OWNER")) {
    return forbidden();
  }

  const body = await req.json().catch(() => ({}));
  let maxSessions: number | null;
  if (body.maxSessions === null) {
    maxSessions = null;
  } else {
    const n = Number(body.maxSessions);
    if (!Number.isInteger(n) || n < 0 || n > 20) {
      return NextResponse.json({ error: "Chegara 0–20 oralig'ida bo'lishi kerak (0 — cheklanmagan)" }, { status: 400 });
    }
    maxSessions = n;
  }

  await prisma.user.update({ where: { id: userId }, data: { maxSessions } });

  // Yangi chegaradan ortiqcha sessiyalar darhol yopiladi (eng eskilari)
  const policy = await getSessionPolicy();
  const limit = maxSessions ?? roleLimit(policy, target.role);
  let closed = 0;
  if (limit > 0) {
    const active = await prisma.userSession.findMany({
      where: { userId, ...(await activeSessionWhere()) },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true },
    });
    closed = await revokeSessions(
      active.slice(limit).map((s) => s.id),
      "limit",
      session.userId
    );
  }

  await audit(session.userId, "SESSION_LIMIT_SET", "User", userId, {
    oldValue: { maxSessions: target.maxSessions },
    newValue: { maxSessions },
  });
  return NextResponse.json({ success: true, limit, closed });
}

/** Barcha sessiyalarni tugatish (o'zi uchun — joriy sessiyadan tashqari hammasi). */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER", "TEACHER"]);
  if (error) return error;
  const { userId } = await params;
  const target = await loadTarget(userId);
  if (!target) return NextResponse.json({ error: "Foydalanuvchi topilmadi" }, { status: 404 });
  if (!canManageSessionsOf(session, target)) return forbidden();

  const own = target.id === session.userId;
  const closed = await revokeUserSessions(userId, own ? "self" : "admin", session.userId, own ? session.sid : undefined);
  if (!own) {
    // Mobil ilova push'lari ham to'xtasin — qayta kirganda yangidan ro'yxatdan o'tadi
    await prisma.deviceToken.deleteMany({ where: { userId } });
  }
  await audit(session.userId, "SESSION_REVOKE_ALL", "User", userId, { newValue: { closed } });
  return NextResponse.json({ success: true, closed });
}
