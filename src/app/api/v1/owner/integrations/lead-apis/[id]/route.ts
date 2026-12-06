import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { LeadSource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { sealSecret } from "@/lib/secret-box";

type Params = { params: Promise<{ id: string }> };
const SOURCES = Object.values(LeadSource);

/**
 * { name?, source?, courseId?, isActive? } — o‘zgartirish; { action: "rotate" } — yangi kalit (eski manzil darhol o‘chadi);
 * { action: "secret", secret } — imzo siri (bo‘sh — o‘chirish).
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  // prisma markaz bo‘yicha cheklangan — boshqa markaz manzili topilmaydi
  const key = await prisma.leadApiKey.findUnique({ where: { id } });
  if (!key) return NextResponse.json({ error: "Manzil topilmadi" }, { status: 404 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });

  if (b.action === "rotate") {
    await prisma.leadApiKey.update({ where: { id }, data: { token: randomBytes(20).toString("hex") } });
    await audit(session.userId, "LEAD_API_ROTATE", "LeadApiKey", id, {});
    return NextResponse.json({ ok: true });
  }
  if (b.action === "secret") {
    const secret = typeof b.secret === "string" ? b.secret.trim() : "";
    if (secret && (secret.length < 8 || secret.length > 200)) return NextResponse.json({ error: "Imzo siri 8–200 belgi" }, { status: 400 });
    await prisma.leadApiKey.update({ where: { id }, data: { secret: secret ? sealSecret(secret) : null } });
    await audit(session.userId, "LEAD_API_SECRET", "LeadApiKey", id, { newValue: { set: Boolean(secret) } });
    return NextResponse.json({ ok: true });
  }

  const data: { name?: string; source?: LeadSource; courseId?: string | null; isActive?: boolean } = {};
  if (typeof b.name === "string") {
    const name = b.name.trim().slice(0, 80);
    if (name.length < 2) return NextResponse.json({ error: "Nom kamida 2 belgi" }, { status: 400 });
    data.name = name;
  }
  if (b.source !== undefined) {
    const source = SOURCES.find((s) => s === b.source);
    if (!source) return NextResponse.json({ error: "Manba noto‘g‘ri" }, { status: 400 });
    data.source = source;
  }
  if (b.courseId !== undefined) {
    const courseId = typeof b.courseId === "string" && b.courseId ? b.courseId : null;
    if (courseId && !(await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } }))) {
      return NextResponse.json({ error: "Kurs topilmadi" }, { status: 400 });
    }
    data.courseId = courseId;
  }
  if (typeof b.isActive === "boolean") data.isActive = b.isActive;
  await prisma.leadApiKey.update({ where: { id }, data });
  await audit(session.userId, "LEAD_API_UPDATE", "LeadApiKey", id, { oldValue: { name: key.name, source: key.source, isActive: key.isActive }, newValue: data });
  return NextResponse.json({ ok: true });
}

/** O‘chirish: manzil darhol ishlamay qoladi; u orqali kelgan lidlar CRM'da qoladi. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const key = await prisma.leadApiKey.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!key) return NextResponse.json({ error: "Manzil topilmadi" }, { status: 404 });
  await prisma.leadApiKey.delete({ where: { id } });
  await audit(session.userId, "LEAD_API_DELETE", "LeadApiKey", id, { oldValue: { name: key.name } });
  return NextResponse.json({ ok: true });
}
