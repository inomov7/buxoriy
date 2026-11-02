import { systemPrisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";

export const TICKET_STATUS: Record<string, string> = { OPEN: "Javob kutilmoqda", ANSWERED: "Javob berildi", CLOSED: "Yopilgan" };

export function cleanText(v: unknown, max = 4000) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Markazdan yangi xabar — platforma jamoasiga (Creator) bildirishnoma. */
export async function notifyCreators(title: string, body: string) {
  const creators = await systemPrisma.user.findMany({ where: { role: "CREATOR", isActive: true }, select: { id: true } });
  await notifyUsers(creators.map((c) => c.id), { type: "ADMIN_MESSAGE", title, body: body.slice(0, 200) }).catch(() => 0);
}

export async function ticketThread(id: string) {
  const t = await systemPrisma.supportTicket.findUnique({
    where: { id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!t) return null;
  const authors = await systemPrisma.user.findMany({ where: { id: { in: [...new Set(t.messages.map((m) => m.authorId))] } }, select: { id: true, firstName: true, lastName: true } });
  const name = new Map(authors.map((a) => [a.id, `${a.firstName} ${a.lastName}`.trim()]));
  return {
    ...t,
    messages: t.messages.map((m) => ({ id: m.id, text: m.text, fromCreator: m.fromCreator, author: m.fromCreator ? "Platforma yordami" : name.get(m.authorId) ?? "—", createdAt: m.createdAt })),
  };
}
