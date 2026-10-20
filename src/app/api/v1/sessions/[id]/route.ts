import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { canManageSessionsOf, revokeSessions } from "@/lib/sessions";

/** Bitta sessiyani (qurilmani) tugatish. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER", "TEACHER"]);
  if (error) return error;
  const { id } = await params;

  const target = await prisma.userSession.findUnique({
    where: { id },
    select: { id: true, revokedAt: true, device: true, user: { select: { id: true, role: true } } },
  });
  if (!target) return NextResponse.json({ error: "Sessiya topilmadi" }, { status: 404 });
  if (!canManageSessionsOf(session, target.user)) return forbidden();
  if (target.revokedAt) return NextResponse.json({ success: true, alreadyEnded: true });

  const own = target.user.id === session.userId;
  await revokeSessions([id], own ? "self" : "admin", session.userId);
  await audit(session.userId, "SESSION_REVOKE", "User", target.user.id, {
    newValue: { sessionId: id, device: target.device },
  });
  return NextResponse.json({ success: true, current: id === session.sid });
}
