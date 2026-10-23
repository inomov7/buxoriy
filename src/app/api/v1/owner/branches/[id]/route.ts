import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

type Params = { params: Promise<{ id: string }> };

/** { name?, address?, phone?, isActive?, groupIds? } — groupIds berilsa, shu guruhlar filialga biriktiriladi. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const branch = await prisma.branch.findFirst({ where: { id: (await params).id } });
  if (!branch) return NextResponse.json({ error: "Filial topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: { name?: string; address?: string; phone?: string; isActive?: boolean } = {};
  if (typeof body.name === "string" && body.name.trim().length >= 2) data.name = body.name.trim().slice(0, 80);
  if (typeof body.address === "string") data.address = body.address.trim().slice(0, 200);
  if (typeof body.phone === "string") data.phone = body.phone.trim().slice(0, 30);
  if (typeof body.isActive === "boolean") data.isActive = body.isActive;
  await prisma.branch.update({ where: { id: branch.id }, data });
  if (Array.isArray(body.groupIds)) {
    const ids = body.groupIds.filter((x: unknown): x is string => typeof x === "string");
    // Faqat shu markaz guruhlari (filtr avtomatik); ro‘yxatdan chiqarilganlar asosiy manzilga qaytadi
    await prisma.group.updateMany({ where: { branchId: branch.id, id: { notIn: ids } }, data: { branchId: null } });
    if (ids.length) await prisma.group.updateMany({ where: { id: { in: ids } }, data: { branchId: branch.id } });
  }
  await audit(session.userId, "BRANCH_UPDATE", "Branch", branch.id, { newValue: { ...data, groupIds: body.groupIds } });
  return NextResponse.json({ success: true });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const branch = await prisma.branch.findFirst({ where: { id: (await params).id } });
  if (!branch) return NextResponse.json({ error: "Filial topilmadi" }, { status: 404 });
  // Guruhlar va xarajatlar o‘chmaydi — filial bog‘lanishi bo‘shatiladi (onDelete: SetNull)
  await prisma.branch.delete({ where: { id: branch.id } });
  await audit(session.userId, "BRANCH_DELETE", "Branch", branch.id, { oldValue: { name: branch.name } });
  return NextResponse.json({ success: true });
}
