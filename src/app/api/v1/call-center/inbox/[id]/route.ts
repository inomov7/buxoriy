import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { checkLimit, hit } from "@/lib/rate-limit";
import { InboxError, linkOrCreateLead, replyToConversation } from "@/lib/meta-inbox";

type Params = { params: Promise<{ id: string }> };

/** Suhbat va xabarlar (ochilganda o‘qilgan deb belgilanadi). */
export async function GET(_req: NextRequest, { params }: Params) {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  // prisma markaz bo‘yicha cheklangan — boshqa markaz suhbati topilmaydi
  const conv = await prisma.metaConversation.findUnique({ where: { id } });
  if (!conv) return NextResponse.json({ error: "Suhbat topilmadi" }, { status: 404 });
  const [messages, lead, users] = await Promise.all([
    prisma.metaMessage.findMany({ where: { conversationId: id }, orderBy: { createdAt: "desc" }, take: 200 }),
    conv.leadId ? prisma.lead.findUnique({ where: { id: conv.leadId }, select: { id: true, name: true, phone: true, status: true, quality: true } }) : null,
    prisma.user.findMany({ where: { isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } }, select: { id: true, firstName: true, lastName: true } }),
  ]);
  if (conv.unread) await prisma.metaConversation.update({ where: { id }, data: { unread: 0 } });
  const names = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
  const since = conv.lastInboundAt ? Date.now() - new Date(conv.lastInboundAt).getTime() : Infinity;
  return NextResponse.json({
    conversation: {
      id: conv.id,
      platform: conv.platform,
      name: conv.name,
      username: conv.username,
      assignedToId: conv.assignedToId,
      lastInboundAt: conv.lastInboundAt,
      // Javob oynasi: 24 soat — oddiy, 7 kungacha — faqat Human Agent ruxsati bilan
      window: since <= 24 * 3_600_000 ? "open" : since <= 7 * 86_400_000 ? "human_agent" : "closed",
    },
    lead,
    staff: users.map((u) => ({ id: u.id, name: names.get(u.id) ?? "" })),
    messages: messages.reverse().map((m) => ({
      id: m.id,
      direction: m.direction,
      text: m.text,
      attachments: (m.attachments as { type: string; url: string | null }[] | null) ?? [],
      sentBy: m.sentById ? (names.get(m.sentById) ?? null) : null,
      createdAt: m.createdAt,
    })),
  });
}

/** Javob yuborish: { text } */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  const key = `inbox-send:${session.userId}`;
  if (checkLimit(key, 60).blocked) return NextResponse.json({ error: "Juda tez yuboryapsiz — biroz kuting" }, { status: 429 });
  hit(key, 60_000);
  if (!(await prisma.metaConversation.findUnique({ where: { id }, select: { id: true } }))) return NextResponse.json({ error: "Suhbat topilmadi" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { text?: unknown } | null;
  try {
    await replyToConversation(id, session.userId, typeof body?.text === "string" ? body.text : "");
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof InboxError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("Direct javob xatosi:", e);
    return NextResponse.json({ error: "Xabarni yuborib bo‘lmadi" }, { status: 502 });
  }
}

/**
 * { action: "lead", phone, name? } — lidga bog‘lash yoki yangi lid yaratish;
 * { action: "assign", userId | null } — mas'ul xodim; { action: "unlink" } — liddan ajratish.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  const conv = await prisma.metaConversation.findUnique({ where: { id }, select: { id: true } });
  if (!conv) return NextResponse.json({ error: "Suhbat topilmadi" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { action?: string; phone?: unknown; name?: unknown; userId?: unknown } | null;
  try {
    if (body?.action === "lead") {
      const leadId = await linkOrCreateLead(id, { phone: String(body.phone ?? ""), name: typeof body.name === "string" ? body.name.slice(0, 80) : undefined });
      await audit(session.userId, "INBOX_LINK_LEAD", "MetaConversation", id, { newValue: { leadId } });
      return NextResponse.json({ ok: true, leadId });
    }
    if (body?.action === "assign") {
      const userId = typeof body.userId === "string" && body.userId ? body.userId : null;
      if (userId && !(await prisma.user.findFirst({ where: { id: userId, isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } }, select: { id: true } }))) {
        return NextResponse.json({ error: "Xodim topilmadi" }, { status: 400 });
      }
      await prisma.metaConversation.update({ where: { id }, data: { assignedToId: userId } });
      return NextResponse.json({ ok: true });
    }
    if (body?.action === "unlink") {
      await prisma.metaConversation.update({ where: { id }, data: { leadId: null } });
      return NextResponse.json({ ok: true });
    }
  } catch (e) {
    if (e instanceof InboxError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  return NextResponse.json({ error: "Amal noto‘g‘ri" }, { status: 400 });
}
