import { NextResponse } from "next/server";
import { getSessionRaw, sessionAllowed, JWTPayload } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isCenterActive } from "@/lib/tenant";

export type StaffRole = "CREATOR" | "OWNER" | "TEACHER" | "CALL_CENTER";

export { isCenterActive, invalidateCenterStatus } from "@/lib/tenant";

type AuthResult =
  | { session: JWTPayload; error: null }
  | { session: null; error: NextResponse };

/**
 * Route handlerlar uchun yagona tekshiruv:
 *   const { session, error } = await authorize(["OWNER"]);
 *   if (error) return error;
 */
export async function authorize(roles: StaffRole[]): Promise<AuthResult> {
  const session = await getSessionRaw();
  if (!session?.userId) {
    return {
      session: null,
      error: NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 }),
    };
  }
  // JWT holatsiz — bloklangan xodim eski tokeni bilan kira olmasligi uchun bazadan tekshiramiz
  const active = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { isActive: true, role: true, centerId: true },
  });
  if (!active?.isActive || active.role !== session.role) {
    return {
      session: null,
      error: NextResponse.json({ error: "Hisob faol emas" }, { status: 401 }),
    };
  }
  if (!(await isCenterActive(active.centerId))) {
    return {
      session: null,
      error: NextResponse.json({ error: "O‘quv markazi faoliyati to‘xtatilgan" }, { status: 403 }),
    };
  }
  if (!roles.includes(session.role as StaffRole)) {
    return {
      session: null,
      error: NextResponse.json({ error: "Ruxsat yo'q" }, { status: 403 }),
    };
  }
  // Xodimning roli (menejer, kassir...) bu amalga ruxsat bermasa
  if (!(await sessionAllowed(session))) {
    return {
      session: null,
      error: NextResponse.json({ error: "Rolingizda bu amalga ruxsat yo‘q" }, { status: 403 }),
    };
  }
  return { session, error: null };
}

/** Sessiyadagi o'qituvchi profili (OWNER uchun null). */
export async function getSessionTeacher(session: JWTPayload) {
  if (session.role !== "TEACHER") return null;
  return prisma.teacher.findUnique({
    where: { userId: session.userId },
    include: { user: true },
  });
}

/**
 * Guruhga kirish huquqi: OWNER — barcha guruhlar, TEACHER — faqat o'z guruhlari.
 */
export async function canAccessGroup(session: JWTPayload, groupId: string): Promise<boolean> {
  if (session.role === "OWNER") return true;
  if (session.role !== "TEACHER") return false;
  const group = await prisma.group.findFirst({
    where: { id: groupId, teacher: { userId: session.userId } },
    select: { id: true },
  });
  return !!group;
}

export async function canAccessChatRoom(session: JWTPayload, roomId: string): Promise<boolean> {
  if (session.role === "OWNER") return true;
  const room = await prisma.chatRoom.findUnique({ where: { id: roomId }, select: { groupId: true } });
  return !!room && canAccessGroup(session, room.groupId);
}

export const forbidden = () => NextResponse.json({ error: "Ruxsat yo'q" }, { status: 403 });

/** Prisma `where` filtri: TEACHER uchun faqat o'z guruhlari. */
export function groupScope(session: JWTPayload) {
  return session.role === "TEACHER" ? { teacher: { userId: session.userId } } : {};
}
