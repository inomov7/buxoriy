import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/**
 * Direct xabarlari (Instagram Direct / Messenger) — suhbatlar ro‘yxati.
 * ?filter=all|unread|mine|nolead &q=ism/username/matn
 */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const sp = req.nextUrl.searchParams;
  const filter = sp.get("filter") ?? "all";
  const q = (sp.get("q") ?? "").trim().slice(0, 60);
  const where: Prisma.MetaConversationWhereInput = {
    ...(filter === "unread" ? { unread: { gt: 0 } } : {}),
    ...(filter === "mine" ? { assignedToId: session.userId } : {}),
    ...(filter === "nolead" ? { leadId: null } : {}),
    ...(q
      ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { username: { contains: q, mode: "insensitive" } }, { lastText: { contains: q, mode: "insensitive" } }] }
      : {}),
  };
  const [rows, unreadTotal, pages] = await Promise.all([
    prisma.metaConversation.findMany({ where, orderBy: { lastMessageAt: "desc" }, take: 100 }),
    prisma.metaConversation.count({ where: { unread: { gt: 0 } } }),
    prisma.metaPage.findMany({ where: { status: { not: "DISCONNECTED" } }, select: { messaging: true } }),
  ]);
  const leadIds = rows.map((r) => r.leadId).filter((x): x is string => !!x);
  const userIds = rows.map((r) => r.assignedToId).filter((x): x is string => !!x);
  const [leads, users] = await Promise.all([
    leadIds.length ? prisma.lead.findMany({ where: { id: { in: leadIds } }, select: { id: true, name: true, phone: true, status: true } }) : [],
    userIds.length ? prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } }) : [],
  ]);
  const leadMap = new Map(leads.map((l) => [l.id, l]));
  const userMap = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
  return NextResponse.json({
    messagingEnabled: pages.some((p) => p.messaging),
    unreadTotal,
    conversations: rows.map((r) => ({
      id: r.id,
      platform: r.platform,
      name: r.name,
      username: r.username,
      lastText: r.lastText,
      lastMessageAt: r.lastMessageAt,
      lastInboundAt: r.lastInboundAt,
      unread: r.unread,
      lead: r.leadId ? (leadMap.get(r.leadId) ?? null) : null,
      assignedTo: r.assignedToId ? { id: r.assignedToId, name: userMap.get(r.assignedToId) ?? "—" } : null,
    })),
  });
}
