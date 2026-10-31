import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { PERMISSION_GROUPS, ROLE_PRESETS } from "@/lib/permissions";
import { parseRoleBody } from "@/lib/roles";

/** Rollar, ruxsatlar katalogi va tayyor shablonlar (faqat to‘liq huquqli super admin). */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const roles = await prisma.customRole.findMany({
    select: { id: true, name: true, description: true, appliesTo: true, perms: true, _count: { select: { users: true } } },
    orderBy: { name: "asc" },
  });
  return NextResponse.json({
    groups: PERMISSION_GROUPS,
    presets: ROLE_PRESETS,
    roles: roles.map((r) => ({ id: r.id, name: r.name, description: r.description, appliesTo: r.appliesTo, perms: r.perms, users: r._count.users })),
  });
}

/** { name, appliesTo: OWNER | CALL_CENTER, perms: string[], description? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { name, appliesTo, perms, description } = parseRoleBody(await req.json().catch(() => ({})));
  if (name.length < 2 || name.length > 40) return NextResponse.json({ error: "Rol nomi 2–40 belgi bo‘lsin" }, { status: 400 });
  if (!appliesTo) return NextResponse.json({ error: "Rol kim uchun: super admin yoki operator" }, { status: 400 });
  if (!perms?.length) return NextResponse.json({ error: "Kamida bitta ruxsatni belgilang" }, { status: 400 });
  if (await prisma.customRole.findFirst({ where: { name }, select: { id: true } })) {
    return NextResponse.json({ error: "Bunday nomli rol bor" }, { status: 409 });
  }
  const role = await prisma.customRole.create({ data: { name, appliesTo, perms, description: description ?? null } });
  await audit(session.userId, "ROLE_CREATE", "CustomRole", role.id, { newValue: { name, appliesTo, perms } });
  return NextResponse.json({ id: role.id }, { status: 201 });
}
