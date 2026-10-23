import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { revokeUserSessions } from "@/lib/sessions";

/** Super admin: { password? } — yangi parol, { isActive? } — bloklash. Ikkalasida ham barcha sessiyalar tugatiladi. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; userId: string }> }) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const { id, userId } = await params;
  const user = await systemPrisma.user.findFirst({ where: { id: userId, centerId: id, role: "OWNER" } });
  if (!user) return NextResponse.json({ error: "Super admin topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: { password?: string; isActive?: boolean; sessionVersion?: { increment: number } } = {};
  if (typeof body.password === "string") {
    if (body.password.length < 6) return NextResponse.json({ error: "Parol kamida 6 belgidan iborat bo‘lsin" }, { status: 400 });
    data.password = await hashPassword(body.password);
  }
  if (typeof body.isActive === "boolean") data.isActive = body.isActive;
  if (Object.keys(data).length === 0) return NextResponse.json({ error: "O‘zgarish yo‘q" }, { status: 400 });
  data.sessionVersion = { increment: 1 };
  await systemPrisma.user.update({ where: { id: user.id }, data });
  await revokeUserSessions(user.id, data.password ? "password" : "blocked", session.userId);
  await audit(session.userId, data.password ? "CENTER_ADMIN_PASSWORD" : "CENTER_ADMIN_STATUS", "User", user.id, {
    newValue: { isActive: data.isActive },
  });
  return NextResponse.json({ success: true });
}
