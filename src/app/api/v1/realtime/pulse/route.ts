import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/**
 * Real vaqt "pulsi" (Vercel'da doimiy ulanish yo‘q — brauzer bir necha soniyada bir marta so‘raydi).
 * Javob juda kichik: o‘zgarish belgilari (versiya) va yangi lidlar. Sahifalar to‘liq ro‘yxatni faqat
 * versiya o‘zgarganda qayta yuklaydi — baza va funksiya chaqiruvlari tejaladi.
 * ?since=<ISO> — shu vaqtdan keyin kelgan lidlar (bildirishnoma uchun).
 */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const now = new Date();
  const sinceRaw = req.nextUrl.searchParams.get("since");
  const since = sinceRaw && !Number.isNaN(Date.parse(sinceRaw)) ? new Date(Math.max(Date.parse(sinceRaw), now.getTime() - 10 * 60_000)) : null;
  const op = session.role === "CALL_CENTER" ? await prisma.callCenterOperator.findUnique({ where: { userId: session.userId }, select: { id: true } }) : null;

  const [leadAgg, fresh, convAgg, unreadDirect, notifications, cbAgg, cbDue] = await Promise.all([
    prisma.lead.aggregate({ _count: { _all: true }, _max: { updatedAt: true } }),
    since
      ? prisma.lead.findMany({ where: { createdAt: { gt: since } }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, name: true, phone: true, source: true, operatorId: true, createdAt: true } })
      : Promise.resolve([]),
    prisma.metaConversation.aggregate({ _max: { lastMessageAt: true } }),
    prisma.metaConversation.count({ where: { unread: { gt: 0 } } }),
    prisma.notification.count({ where: { userId: session.userId, isRead: false } }),
    prisma.callback.aggregate({ where: op ? { operatorId: op.id } : {}, _count: { _all: true }, _max: { updatedAt: true } }),
    prisma.callback.count({ where: { isCompleted: false, scheduledAt: { lte: now }, ...(op ? { operatorId: op.id } : {}) } }),
  ]);

  return NextResponse.json(
    {
      now: now.toISOString(),
      leads: {
        version: `${leadAgg._count._all}:${leadAgg._max.updatedAt?.getTime() ?? 0}`,
        // Operatorga — biriktirilmagan yoki o‘ziga biriktirilgan yangi lidlar
        fresh: fresh.filter((l) => !op || !l.operatorId || l.operatorId === op.id).map(({ operatorId: _o, ...l }) => l),
      },
      direct: { version: String(convAgg._max.lastMessageAt?.getTime() ?? 0), unread: unreadDirect },
      notifications: { unread: notifications },
      callbacks: { version: `${cbAgg._count._all}:${cbAgg._max.updatedAt?.getTime() ?? 0}`, due: cbDue },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
