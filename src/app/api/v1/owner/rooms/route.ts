import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

/** Xonalar: nomi, sig‘imi, filiali va nechta guruh ishlatayotgani. */
export async function GET() {
  const { error } = await authorize(["OWNER", "TEACHER", "CALL_CENTER"]);
  if (error) return error;
  const rooms = await prisma.room.findMany({
    where: { isActive: true },
    select: { id: true, name: true, capacity: true, branchId: true, branch: { select: { name: true } }, _count: { select: { groups: { where: { status: "ACTIVE" } } } } },
    orderBy: { name: "asc" },
  });
  return NextResponse.json(rooms.map((r) => ({ id: r.id, name: r.name, capacity: r.capacity, branchId: r.branchId, branchName: r.branch?.name ?? null, groups: r._count.groups })));
}

/** { name, capacity?, branchId? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  const capacity = Math.round(Number(body.capacity ?? 15));
  if (!name) return NextResponse.json({ error: "Xona nomini kiriting" }, { status: 400 });
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) return NextResponse.json({ error: "Sig‘im 1–500" }, { status: 400 });
  const branchId = typeof body.branchId === "string" && body.branchId ? body.branchId : null;
  if (branchId && !(await prisma.branch.findFirst({ where: { id: branchId }, select: { id: true } }))) {
    return NextResponse.json({ error: "Filial topilmadi" }, { status: 404 });
  }
  const exists = await prisma.room.findFirst({ where: { name }, select: { id: true, isActive: true } });
  if (exists?.isActive) return NextResponse.json({ error: "Bunday xona bor" }, { status: 409 });
  const room = exists
    ? await prisma.room.update({ where: { id: exists.id }, data: { isActive: true, capacity, branchId } })
    : await prisma.room.create({ data: { name, capacity, branchId } });
  await audit(session.userId, "ROOM_CREATE", "Room", room.id, { newValue: { name, capacity } });
  return NextResponse.json({ id: room.id }, { status: 201 });
}
