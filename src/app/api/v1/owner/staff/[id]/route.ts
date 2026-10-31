import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { hashPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { normalizeUzPhone } from "@/lib/creator";
import { generatePassword, passwordProblem } from "@/lib/passwords";
import { invalidateAccess, isFullOwner } from "@/lib/permissions";
import { revokeUserSessions } from "@/lib/sessions";

type Params = { params: Promise<{ id: string }> };

/**
 * Xodimni boshqarish: { firstName?, lastName?, phone?, customRoleId? (null — to‘liq huquq), isActive?,
 * resetPassword?: true | "yangi parol", logoutAll?: true }.
 * Cheklovlar: o‘zini bloklash/cheklash mumkin emas; oxirgi to‘liq huquqli super admin saqlanadi;
 * super adminlar va rollar bilan faqat to‘liq huquqli super admin ishlaydi.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const target = await prisma.user.findFirst({
    where: { id, role: { in: ["OWNER", "CALL_CENTER", "TEACHER"] } },
    select: { id: true, role: true, isActive: true, customRoleId: true, phone: true, firstName: true, lastName: true },
  });
  if (!target) return NextResponse.json({ error: "Xodim topilmadi" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const full = await isFullOwner(session.userId, session.role);
  const self = target.id === session.userId;
  if (target.role === "OWNER" && !full && !self) {
    return NextResponse.json({ error: "Super adminlarni faqat asosiy super admin boshqaradi" }, { status: 403 });
  }

  const data: Prisma.UserUpdateInput = {};
  let newPassword: string | null = null;
  let revoke = false;

  if (typeof body.firstName === "string" && body.firstName.trim()) data.firstName = body.firstName.trim();
  if (typeof body.lastName === "string") data.lastName = body.lastName.trim();
  if (body.phone !== undefined) {
    const phone = normalizeUzPhone(body.phone);
    if (!phone) return NextResponse.json({ error: "Telefon raqami noto‘g‘ri" }, { status: 400 });
    if (phone !== target.phone) {
      const taken = await prisma.user.findFirst({ where: { phone, id: { not: target.id } }, select: { id: true } });
      if (taken) return NextResponse.json({ error: `${phone} raqami band` }, { status: 409 });
      data.phone = phone;
      revoke = true; // login o‘zgardi — eski sessiyalar yopiladi
    }
  }

  // Oxirgi to‘liq huquqli super admin cheklanmasin / bloklanmasin
  const wouldLoseFullOwner =
    target.role === "OWNER" && !target.customRoleId && ((body.isActive === false) || (typeof body.customRoleId === "string" && body.customRoleId));
  if (wouldLoseFullOwner) {
    const others = await prisma.user.count({ where: { role: "OWNER", isActive: true, customRoleId: null, id: { not: target.id } } });
    if (others === 0) return NextResponse.json({ error: "Kamida bitta to‘liq huquqli super admin qolishi kerak" }, { status: 400 });
  }

  if (body.customRoleId !== undefined) {
    if (!full) return NextResponse.json({ error: "Rol berish faqat asosiy super adminga ruxsat etilgan" }, { status: 403 });
    if (self) return NextResponse.json({ error: "O‘zingizning rolingizni o‘zgartira olmaysiz" }, { status: 400 });
    if (body.customRoleId === null || body.customRoleId === "") {
      data.customRole = { disconnect: true };
    } else {
      const r = await prisma.customRole.findUnique({ where: { id: String(body.customRoleId) }, select: { id: true, appliesTo: true } });
      if (!r) return NextResponse.json({ error: "Rol topilmadi" }, { status: 404 });
      if (r.appliesTo !== target.role) return NextResponse.json({ error: "Bu rol xodim lavozimiga mos emas" }, { status: 400 });
      data.customRole = { connect: { id: r.id } };
    }
  }

  if (typeof body.isActive === "boolean" && body.isActive !== target.isActive) {
    if (self) return NextResponse.json({ error: "O‘zingizni bloklay olmaysiz" }, { status: 400 });
    data.isActive = body.isActive;
    if (!body.isActive) revoke = true;
  }

  if (body.resetPassword) {
    const given = typeof body.resetPassword === "string" ? body.resetPassword.trim() : "";
    const weak = given ? passwordProblem(given) : null;
    if (weak) return NextResponse.json({ error: weak }, { status: 400 });
    const fresh = given || generatePassword();
    newPassword = fresh;
    data.password = await hashPassword(fresh);
    revoke = true;
  }
  if (body.logoutAll) revoke = true;

  if (Object.keys(data).length) {
    // Eski tokenlar ham bekor bo‘lsin
    if (revoke) data.sessionVersion = { increment: 1 };
    await prisma.user.update({ where: { id: target.id }, data });
  }
  let closed = 0;
  if (revoke) {
    closed = await revokeUserSessions(target.id, data.isActive === false ? "blocked" : newPassword ? "password" : "admin", session.userId);
    if (!data.sessionVersion) await prisma.user.update({ where: { id: target.id }, data: { sessionVersion: { increment: 1 } } });
  }
  invalidateAccess(target.id);

  await audit(session.userId, "STAFF_UPDATE", "User", target.id, {
    oldValue: { isActive: target.isActive, customRoleId: target.customRoleId, phone: target.phone },
    newValue: {
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      ...(body.customRoleId !== undefined ? { customRoleId: body.customRoleId || null } : {}),
      ...(data.phone ? { phone: data.phone } : {}),
      ...(newPassword ? { passwordReset: true } : {}),
      ...(body.logoutAll ? { logoutAll: true } : {}),
    },
  });
  return NextResponse.json({ ok: true, closedSessions: closed, ...(newPassword ? { password: newPassword, login: data.phone ?? target.phone } : {}) });
}
