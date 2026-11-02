import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { cleanText, notifyCreators } from "@/lib/support";

/** Markazning platformaga yozgan yordam so‘rovlari. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const tickets = await prisma.supportTicket.findMany({
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    take: 100,
    include: { messages: { orderBy: { createdAt: "desc" }, take: 1, select: { text: true, fromCreator: true, createdAt: true } } },
  });
  return NextResponse.json({ tickets: tickets.map(({ messages, ...t }) => ({ ...t, last: messages[0] ?? null })) });
}

/** Yangi so‘rov: { subject, text } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const subject = cleanText(body.subject, 150);
  const text = cleanText(body.text);
  if (subject.length < 3 || text.length < 3) return NextResponse.json({ error: "Mavzu va xabarni yozing" }, { status: 400 });
  const openCount = await prisma.supportTicket.count({ where: { status: { not: "CLOSED" } } });
  if (openCount >= 20) return NextResponse.json({ error: "Ochiq so‘rovlar juda ko‘p — avvalgilarini yoping" }, { status: 429 });
  const ticket = await prisma.supportTicket.create({
    data: { centerId: session.centerId!, createdById: session.userId, subject, messages: { create: { authorId: session.userId, text } } },
  });
  const center = session.centerId ? await prisma.center.findUnique({ where: { id: session.centerId }, select: { name: true } }) : null;
  await notifyCreators(`Yordam so‘rovi: ${center?.name ?? "markaz"}`, `${subject} — ${text}`);
  return NextResponse.json({ ok: true, id: ticket.id }, { status: 201 });
}
