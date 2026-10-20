import { NextRequest, NextResponse } from "next/server";
import type { Prisma, SystemRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { activeSessionWhere, getSessionPolicy, manageableRoles, roleLimit } from "@/lib/sessions";

const ROLES: SystemRole[] = ["OWNER", "TEACHER", "CALL_CENTER", "STUDENT"];

/**
 * Faol sessiyalar ro'yxati.
 *  ?role=TEACHER  — rol bo'yicha filtr
 *  ?q=ali         — ism yoki telefon bo'yicha qidiruv
 *  ?mine=1        — faqat o'zimning sessiyalarim
 *  ?history=1     — tugatilgan sessiyalar (oxirgi 100 ta)
 * Direktor hammasini, operator — o'qituvchi va o'quvchilarnikini, o'qituvchi — faqat o'zinikini ko'radi.
 */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER", "TEACHER"]);
  if (error) return error;

  const params = req.nextUrl.searchParams;
  const allowed = manageableRoles(session);
  const mine = params.get("mine") === "1" || (allowed !== null && allowed.length === 0);
  const history = params.get("history") === "1";
  const role = params.get("role") as SystemRole | null;
  const q = params.get("q")?.trim();

  const userWhere: Prisma.UserWhereInput = mine
    ? { id: session.userId }
    : {
        ...(allowed ? { role: { in: allowed as SystemRole[] } } : {}),
        ...(role && ROLES.includes(role) && (!allowed || allowed.includes(role)) ? { role } : {}),
        ...(q
          ? {
              OR: [
                { firstName: { contains: q, mode: "insensitive" } },
                { lastName: { contains: q, mode: "insensitive" } },
                { phone: { contains: q.replace(/\s/g, "") } },
              ],
            }
          : {}),
      };

  const sessions = await prisma.userSession.findMany({
    where: {
      user: userWhere,
      ...(history ? { revokedAt: { not: null } } : await activeSessionWhere()),
    },
    orderBy: history ? { revokedAt: "desc" } : { lastSeenAt: "desc" },
    take: history ? 100 : 500,
    select: {
      id: true,
      channel: true,
      device: true,
      ip: true,
      createdAt: true,
      lastSeenAt: true,
      revokedAt: true,
      revokedReason: true,
      user: { select: { id: true, firstName: true, lastName: true, phone: true, role: true, maxSessions: true } },
    },
  });

  const policy = await getSessionPolicy();
  return NextResponse.json({
    currentSessionId: session.sid ?? null,
    canManageOthers: !mine,
    canEditPolicy: session.role === "OWNER",
    policy,
    sessions: sessions.map((s) => ({
      ...s,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      revokedAt: s.revokedAt?.toISOString() ?? null,
      user: {
        ...s.user,
        limit: s.user.maxSessions ?? roleLimit(policy, s.user.role),
        limitIsCustom: s.user.maxSessions !== null,
      },
    })),
  });
}
