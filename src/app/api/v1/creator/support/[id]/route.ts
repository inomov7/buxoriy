import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { notifyUsers } from "@/lib/notify";
import { cleanText, ticketThread } from "@/lib/support";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const thread = await ticketThread((await params).id);
  if (!thread) return NextResponse.json({ error: "So‘rov topilmadi" }, { status: 404 });
  const center = await systemPrisma.center.findUnique({ where: { id: thread.centerId }, select: { name: true, code: true } });
  return NextResponse.json({ ...thread, center });
}

/** Javob: { text } — so‘rov «Javob berildi» holatiga o‘tadi, yozgan super adminga bildirishnoma. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const { id } = await params;
  const t = await systemPrisma.supportTicket.findUnique({ where: { id }, select: { id: true, subject: true, createdById: true } });
  if (!t) return NextResponse.json({ error: "So‘rov topilmadi" }, { status: 404 });
  const text = cleanText((await req.json().catch(() => ({}))).text);
  if (!text) return NextResponse.json({ error: "Javobni yozing" }, { status: 400 });
  await systemPrisma.supportMessage.create({ data: { ticketId: id, authorId: session.userId, fromCreator: true, text } });
  await systemPrisma.supportTicket.update({ where: { id }, data: { status: "ANSWERED" } });
  await notifyUsers([t.createdById], { type: "ADMIN_MESSAGE", title: `Yordam: javob keldi`, body: `${t.subject} — ${text.slice(0, 160)}` }).catch(() => 0);
  return NextResponse.json({ ok: true });
}

/** Holatni o‘zgartirish: { status: "CLOSED" | "OPEN" } */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const { id } = await params;
  const status = (await req.json().catch(() => ({}))).status;
  if (!["CLOSED", "OPEN"].includes(status)) return NextResponse.json({ error: "Holat noto‘g‘ri" }, { status: 400 });
  const res = await systemPrisma.supportTicket.updateMany({ where: { id }, data: { status } });
  if (!res.count) return NextResponse.json({ error: "So‘rov topilmadi" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
