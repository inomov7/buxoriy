import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { isStageBase, isStageColor } from "@/lib/lead-stages";

type Ctx = { params: Promise<{ id: string }> };

/** Tahrirlash: { name?, color?, afterStatus?, move?: "up" | "down" } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const stage = await prisma.leadStage.findUnique({ where: { id } });
  if (!stage) return NextResponse.json({ error: "Bosqich topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));

  if (body.move === "up" || body.move === "down") {
    const siblings = await prisma.leadStage.findMany({ where: { afterStatus: stage.afterStatus }, orderBy: [{ order: "asc" }, { createdAt: "asc" }], select: { id: true } });
    const i = siblings.findIndex((s) => s.id === id);
    const j = body.move === "up" ? i - 1 : i + 1;
    if (j >= 0 && j < siblings.length) {
      [siblings[i], siblings[j]] = [siblings[j], siblings[i]];
      await prisma.$transaction(siblings.map((s, order) => prisma.leadStage.update({ where: { id: s.id }, data: { order } })));
    }
    return NextResponse.json({ ok: true });
  }

  const data: { name?: string; color?: string; afterStatus?: typeof stage.afterStatus; order?: number } = {};
  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
    if (name.length < 2) return NextResponse.json({ error: "Bosqich nomi kamida 2 belgi" }, { status: 400 });
    if (await prisma.leadStage.findFirst({ where: { id: { not: id }, name: { equals: name, mode: "insensitive" } } })) {
      return NextResponse.json({ error: "Bunday nomli bosqich bor" }, { status: 409 });
    }
    data.name = name;
  }
  if (body.color !== undefined) {
    if (!isStageColor(body.color)) return NextResponse.json({ error: "Rang noto‘g‘ri" }, { status: 400 });
    data.color = body.color;
  }
  if (body.afterStatus !== undefined && body.afterStatus !== stage.afterStatus) {
    if (!isStageBase(body.afterStatus)) return NextResponse.json({ error: "Asosiy bosqich noto‘g‘ri" }, { status: 400 });
    data.afterStatus = body.afterStatus;
    const last = await prisma.leadStage.findFirst({ where: { afterStatus: body.afterStatus }, orderBy: { order: "desc" }, select: { order: true } });
    data.order = (last?.order ?? -1) + 1;
  }
  const updated = await prisma.$transaction(async (tx) => {
    const s = await tx.leadStage.update({ where: { id }, data });
    // Joyi o‘zgardi — shu bosqichdagi lidlarning holati ham yangi asosiy bosqichga mos keladi
    if (data.afterStatus) await tx.lead.updateMany({ where: { stageId: id }, data: { status: data.afterStatus, statusChangedAt: new Date() } });
    return s;
  });
  await audit(session.userId, "LEAD_STAGE_UPDATE", "LeadStage", id, { oldValue: { name: stage.name, afterStatus: stage.afterStatus }, newValue: data });
  return NextResponse.json({ stage: updated });
}

/** O‘chirish: lidlar o‘chmaydi — asosiy ustunga (afterStatus) qaytadi. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const stage = await prisma.leadStage.findUnique({ where: { id } });
  if (!stage) return NextResponse.json({ error: "Bosqich topilmadi" }, { status: 404 });
  const moved = await prisma.$transaction(async (tx) => {
    const r = await tx.lead.updateMany({ where: { stageId: id }, data: { stageId: null } });
    await tx.leadStage.delete({ where: { id } });
    return r.count;
  });
  await audit(session.userId, "LEAD_STAGE_DELETE", "LeadStage", id, { oldValue: { name: stage.name, leads: moved } });
  return NextResponse.json({ ok: true, moved });
}
