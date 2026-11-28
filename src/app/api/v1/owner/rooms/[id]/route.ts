import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

type Params = { params: Promise<{ id: string }> };

/** { name?, capacity? } */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const room = await prisma.room.findUnique({ where: { id }, select: { id: true } });
  if (!room) return NextResponse.json({ error: "Xona topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: { name?: string; capacity?: number } = {};
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 40);
  if (body.capacity !== undefined) {
    const c = Math.round(Number(body.capacity));
    if (!Number.isInteger(c) || c < 1 || c > 500) return NextResponse.json({ error: "Sig‘im 1–500" }, { status: 400 });
    data.capacity = c;
  }
  await prisma.room.update({ where: { id }, data });
  if (data.name) await prisma.group.updateMany({ where: { roomId: id }, data: { room: data.name } });
  await audit(session.userId, "ROOM_UPDATE", "Room", id, { newValue: data });
  return NextResponse.json({ ok: true });
}

/** O‘chirish — faol guruhlar ishlatayotgan bo‘lsa ruxsat yo‘q. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const room = await prisma.room.findUnique({ where: { id }, select: { id: true } });
  if (!room) return NextResponse.json({ error: "Xona topilmadi" }, { status: 404 });
  const used = await prisma.group.count({ where: { roomId: id, status: "ACTIVE" } });
  if (used) return NextResponse.json({ error: `Bu xonada ${used} ta faol guruh bor` }, { status: 409 });
  await prisma.room.update({ where: { id }, data: { isActive: false } });
  await audit(session.userId, "ROOM_DELETE", "Room", id, {});
  return NextResponse.json({ ok: true });
}
