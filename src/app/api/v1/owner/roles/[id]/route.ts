import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { invalidateAccess } from "@/lib/permissions";
import { parseRoleBody } from "@/lib/roles";

type Params = { params: Promise<{ id: string }> };

/** Rolni tahrirlash: { name?, perms?, description? } — biriktirilgan xodimlarga darhol (≤15 soniya) ta'sir qiladi. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const role = await prisma.customRole.findUnique({ where: { id }, select: { id: true, name: true, perms: true } });
  if (!role) return NextResponse.json({ error: "Rol topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const { name, perms, description } = parseRoleBody(body);
  const data: { name?: string; perms?: string[]; description?: string | null } = {};
  if (body.name !== undefined) {
    if (name.length < 2 || name.length > 40) return NextResponse.json({ error: "Rol nomi 2–40 belgi bo‘lsin" }, { status: 400 });
    if (name !== role.name && (await prisma.customRole.findFirst({ where: { name }, select: { id: true } }))) {
      return NextResponse.json({ error: "Bunday nomli rol bor" }, { status: 409 });
    }
    data.name = name;
  }
  if (body.perms !== undefined) {
    if (!perms?.length) return NextResponse.json({ error: "Kamida bitta ruxsatni belgilang" }, { status: 400 });
    data.perms = perms;
  }
  if (description !== undefined) data.description = description;
  await prisma.customRole.update({ where: { id }, data });
  invalidateAccess();
  await audit(session.userId, "ROLE_UPDATE", "CustomRole", id, { oldValue: { name: role.name, perms: role.perms }, newValue: data });
  return NextResponse.json({ ok: true });
}

/** Rolni o‘chirish — biriktirilgan xodimlar bo‘lsa, avval ularga boshqa rol berilishi kerak. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const role = await prisma.customRole.findUnique({ where: { id }, select: { name: true, _count: { select: { users: true } } } });
  if (!role) return NextResponse.json({ error: "Rol topilmadi" }, { status: 404 });
  if (role._count.users > 0) {
    return NextResponse.json({ error: `Bu rolda ${role._count.users} ta xodim bor — avval ularning rolini o‘zgartiring` }, { status: 409 });
  }
  await prisma.customRole.delete({ where: { id } });
  await audit(session.userId, "ROLE_DELETE", "CustomRole", id, { oldValue: { name: role.name } });
  return NextResponse.json({ ok: true });
}
