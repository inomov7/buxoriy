import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { hashPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { normalizeUzPhone } from "@/lib/creator";
import { generatePassword, passwordProblem } from "@/lib/passwords";
import { isFullOwner } from "@/lib/permissions";

const STAFF_ROLES = ["OWNER", "CALL_CENTER", "TEACHER"] as const;
type StaffRoleName = (typeof STAFF_ROLES)[number];
const isStaffRole = (v: unknown): v is StaffRoleName => typeof v === "string" && (STAFF_ROLES as readonly string[]).includes(v);

/** Markaz xodimlari (super adminlar, operatorlar, ustozlar) va rollar ro‘yxati. */
export async function GET() {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const [users, roles, sessions] = await Promise.all([
    prisma.user.findMany({
      where: { role: { in: [...STAFF_ROLES] } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        pbxExtension: true,
        twoFactorEnabled: true,
        customRole: { select: { id: true, name: true } },
        teacher: { select: { specialty: true } },
      },
      orderBy: [{ role: "asc" }, { firstName: "asc" }],
    }),
    prisma.customRole.findMany({
      select: { id: true, name: true, appliesTo: true, perms: true, description: true, _count: { select: { users: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.userSession.groupBy({ by: ["userId"], where: { revokedAt: null }, _count: { _all: true } }),
  ]);
  const online = new Map(sessions.map((s) => [s.userId, s._count._all]));
  return NextResponse.json({
    me: { id: session.userId, full: await isFullOwner(session.userId, session.role) },
    staff: users.map((u) => ({
      id: u.id,
      name: `${u.firstName} ${u.lastName}`.trim(),
      firstName: u.firstName,
      lastName: u.lastName,
      phone: u.phone,
      role: u.role,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      extension: u.pbxExtension,
      twoFactor: u.twoFactorEnabled,
      specialty: u.teacher?.specialty ?? null,
      customRole: u.customRole,
      sessions: online.get(u.id) ?? 0,
    })),
    roles: roles.map((r) => ({ id: r.id, name: r.name, appliesTo: r.appliesTo, perms: r.perms, description: r.description, users: r._count.users })),
  });
}

/**
 * Yangi xodim: { role: OWNER | CALL_CENTER | TEACHER, firstName, lastName, phone, password?, customRoleId?, specialty? }.
 * Super admin qo‘shish va rol biriktirish — faqat to‘liq huquqli super admin. Javobda login va parol (bir marta).
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const role = body.role;
  if (!isStaffRole(role)) return NextResponse.json({ error: "Lavozimni tanlang" }, { status: 400 });

  const full = await isFullOwner(session.userId, session.role);
  const customRoleId = typeof body.customRoleId === "string" && body.customRoleId ? body.customRoleId : null;
  if ((role === "OWNER" || customRoleId) && !full) {
    return NextResponse.json({ error: "Super admin qo‘shish va rol berish faqat asosiy super adminga ruxsat etilgan" }, { status: 403 });
  }

  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const phone = normalizeUzPhone(body.phone);
  if (!firstName) return NextResponse.json({ error: "Ismni kiriting" }, { status: 400 });
  if (!phone) return NextResponse.json({ error: "Telefon raqami noto‘g‘ri" }, { status: 400 });

  if (customRoleId) {
    const r = await prisma.customRole.findUnique({ where: { id: customRoleId }, select: { appliesTo: true } });
    if (!r) return NextResponse.json({ error: "Rol topilmadi" }, { status: 404 });
    if (r.appliesTo !== role) return NextResponse.json({ error: "Bu rol tanlangan lavozimga mos emas" }, { status: 400 });
  }

  const exists = await prisma.user.findFirst({ where: { phone }, select: { role: true } });
  if (exists) return NextResponse.json({ error: `${phone} raqami markazda allaqachon ro‘yxatdan o‘tgan` }, { status: 409 });

  const given = typeof body.password === "string" ? body.password.trim() : "";
  const weak = given ? passwordProblem(given) : null;
  if (weak) return NextResponse.json({ error: weak }, { status: 400 });
  const password = given || generatePassword();

  const user = await prisma.user.create({
    data: {
      firstName,
      lastName,
      phone,
      password: await hashPassword(password),
      role,
      isActive: true,
      customRoleId,
      ...(role === "CALL_CENTER" ? { callCenterOperator: { create: {} } } : {}),
      ...(role === "TEACHER"
        ? { teacher: { create: { specialty: typeof body.specialty === "string" && body.specialty.trim() ? body.specialty.trim() : "Umumiy" } } }
        : {}),
    },
    select: { id: true },
  });
  await audit(session.userId, "STAFF_CREATE", "User", user.id, { newValue: { role, name: `${firstName} ${lastName}`.trim(), phone } });
  return NextResponse.json({ id: user.id, login: phone, password }, { status: 201 });
}
