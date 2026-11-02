import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { cleanText, notifyCreators, ticketThread } from "@/lib/support";

type Ctx = { params: Promise<{ id: string }> };

async function own(id: string) {
  // prisma markaz bilan cheklangan — boshqa markaz so‘rovi topilmaydi
  return prisma.supportTicket.findFirst({ where: { id }, select: { id: true, subject: true, status: true } });
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  if (!(await own(id))) return NextResponse.json({ error: "So‘rov topilmadi" }, { status: 404 });
  return NextResponse.json(await ticketThread(id));
}

/** Xabar qo‘shish: { text } — yopilgan so‘rov qayta ochiladi. */
export async function POST(req: NextRequest, { params }: Ctx) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const t = await own(id);
  if (!t) return NextResponse.json({ error: "So‘rov topilmadi" }, { status: 404 });
  const text = cleanText((await req.json().catch(() => ({}))).text);
  if (!text) return NextResponse.json({ error: "Xabarni yozing" }, { status: 400 });
  await prisma.supportMessage.create({ data: { ticketId: id, authorId: session.userId, text } });
  await prisma.supportTicket.update({ where: { id }, data: { status: "OPEN" } });
  await notifyCreators(`Yordam so‘rovi: yangi xabar`, `${t.subject} — ${text}`);
  return NextResponse.json({ ok: true });
}

/** So‘rovni yopish. */
export async function PATCH(_req: NextRequest, { params }: Ctx) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  if (!(await own(id))) return NextResponse.json({ error: "So‘rov topilmadi" }, { status: 404 });
  await prisma.supportTicket.update({ where: { id }, data: { status: "CLOSED" } });
  return NextResponse.json({ ok: true });
}
