import type { MetaPage, Prisma } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { ingestLead, normalizePhone } from "@/lib/lead-intake";
import { markFirstContact } from "@/lib/lead-routing";
import { MetaApiError, messagingProfile, metaErrorText, sendPageMessage } from "@/lib/meta";
import { ctxForPage } from "@/lib/meta-settings";
import { notifyUsers } from "@/lib/notify";
import { openSecret } from "@/lib/secret-box";
import { isCenterActive } from "@/lib/tenant";

/**
 * Instagram Direct va Messenger xabarlari CRM ichida: mijoz yozsa suhbat ochiladi, operator CRM'dan javob beradi.
 * Mijoz xabarida telefon raqami bo‘lsa — avtomatik lid yaratiladi (yoki mavjud lidga bog‘lanadi).
 * Meta qoidasi: javob mijozning oxirgi xabaridan 24 soat ichida (HUMAN_AGENT ruxsati bilan — 7 kun).
 */

export type Platform = "instagram" | "messenger";

interface MessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean; is_deleted?: boolean; attachments?: { type?: string; payload?: { url?: string } }[] };
  postback?: { mid?: string; title?: string; payload?: string };
}

const HOUR = 3_600_000;

export class InboxError extends Error {}

/** Matndagi O‘zbekiston telefon raqami (+998 XX XXX XX XX yoki 9 xonali). */
export function phoneInText(text: string | null | undefined): string | null {
  for (const m of (text ?? "").matchAll(/\+?\d[\d\s\-().]{7,17}\d/g)) {
    const d = m[0].replace(/\D/g, "");
    if ((d.length === 12 && d.startsWith("998")) || (d.length === 9 && /^(20|33|50|55|61|62|65|66|67|69|70|71|72|73|74|75|76|77|78|79|88|90|91|93|94|95|97|98|99)/.test(d))) {
      return normalizePhone(d);
    }
  }
  return null;
}

/** Webhook'dagi sahifa: Messenger — Facebook sahifa ID, Instagram — Instagram hisob ID. */
export async function pageForEntry(object: string, entryId: string) {
  if (!/^\d{5,25}$/.test(entryId)) return null;
  const page =
    object === "instagram"
      ? await systemPrisma.metaPage.findFirst({ where: { igAccountId: entryId, status: { not: "DISCONNECTED" } } })
      : await systemPrisma.metaPage.findUnique({ where: { pageId: entryId } });
  if (!page?.centerId || page.status === "DISCONNECTED" || !page.messaging) return null;
  return page;
}

/** Bitta xabar hodisasini yozish. Yangi suhbat bo‘lsa — id qaytaradi (profilni fonda olish uchun). */
export async function recordMessagingEvent(page: MetaPage, platform: Platform, ev: MessagingEvent): Promise<{ conversationId: string; isNew: boolean } | null> {
  if (!page.centerId || !(await isCenterActive(page.centerId))) return null;
  if (ev.message?.is_deleted) return null;
  const echo = ev.message?.is_echo === true;
  const psid = echo ? ev.recipient?.id : ev.sender?.id;
  if (!psid || !/^\d{5,30}$/.test(psid)) return null;
  const text = (ev.message?.text ?? ev.postback?.title ?? "").slice(0, 4000) || null;
  const attachments = (ev.message?.attachments ?? []).slice(0, 10).map((a) => ({ type: String(a.type ?? "file").slice(0, 20), url: typeof a.payload?.url === "string" ? a.payload.url.slice(0, 2000) : null }));
  if (!text && !attachments.length) return null;
  const mid = (ev.message?.mid ?? ev.postback?.mid ?? null)?.slice(0, 300) ?? null;
  if (mid && (await systemPrisma.metaMessage.findUnique({ where: { mid }, select: { id: true } }))) return null;
  const at = ev.timestamp && ev.timestamp > 1e12 ? new Date(ev.timestamp) : new Date();
  const preview = (text ?? `📎 ${attachments[0]?.type ?? "fayl"}`).slice(0, 200);

  let isNew = false;
  let conv = await systemPrisma.metaConversation.findUnique({ where: { pageId_psid: { pageId: page.pageId, psid } } });
  if (!conv) {
    try {
      conv = await systemPrisma.metaConversation.create({ data: { centerId: page.centerId, pageId: page.pageId, platform, psid, lastMessageAt: at, lastText: preview } });
      isNew = true;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e;
      conv = await systemPrisma.metaConversation.findUniqueOrThrow({ where: { pageId_psid: { pageId: page.pageId, psid } } });
    }
  }
  try {
    await systemPrisma.metaMessage.create({
      data: { conversationId: conv.id, mid, direction: echo ? "out" : "in", text, attachments: attachments.length ? (attachments as unknown as Prisma.InputJsonValue) : undefined },
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return null; // Meta qayta yubordi — allaqachon yozilgan
    throw e;
  }
  const wasRead = conv.unread === 0;
  conv = await systemPrisma.metaConversation.update({
    where: { id: conv.id },
    data: {
      lastMessageAt: at > conv.lastMessageAt ? at : conv.lastMessageAt,
      lastText: preview,
      ...(echo ? {} : { lastInboundAt: at, unread: { increment: 1 } }),
    },
  });
  if (echo) return { conversationId: conv.id, isNew };

  // Telefon yozdi — lid (yoki mavjud lidga bog‘lash)
  if (!conv.leadId) {
    const phone = phoneInText(text);
    if (phone) await linkOrCreateLead(conv.id, { phone, note: text ?? undefined }).catch((e) => console.error("Direct lid xatosi:", e));
  }
  // Bildirishnoma: yangi suhbat yoki o‘qilgan suhbatga yangi xabar (har xabarga emas)
  if (isNew || wasRead) {
    const fresh = await systemPrisma.metaConversation.findUnique({ where: { id: conv.id }, select: { assignedToId: true, name: true, username: true } });
    const to = fresh?.assignedToId
      ? [fresh.assignedToId]
      : (await systemPrisma.user.findMany({ where: { centerId: page.centerId, isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } }, select: { id: true } })).map((u) => u.id);
    const who = fresh?.name ?? (fresh?.username ? `@${fresh.username}` : platform === "instagram" ? "Instagram mijoz" : "Messenger mijoz");
    await notifyUsers(to, { type: "NEW_MESSAGE", title: `${platform === "instagram" ? "Instagram Direct" : "Messenger"}: ${who}`, body: preview, data: { conversationId: conv.id } }).catch(() => 0);
  }
  return { conversationId: conv.id, isNew };
}

/** Yangi suhbat: mijoz ismi/username (fonda, xato bo‘lsa jim). */
export async function fillProfile(conversationId: string) {
  const conv = await systemPrisma.metaConversation.findUnique({ where: { id: conversationId } });
  if (!conv || conv.name) return;
  const page = await systemPrisma.metaPage.findUnique({ where: { pageId: conv.pageId } });
  if (!page?.accessToken) return;
  const p = await messagingProfile(conv.psid, openSecret(page.accessToken), conv.platform as Platform, await ctxForPage(page));
  if (p?.name || p?.username) {
    await systemPrisma.metaConversation.update({ where: { id: conv.id }, data: { name: p.name?.slice(0, 120) ?? null, username: p.username?.slice(0, 60) ?? null } });
    if (conv.leadId && p.username && conv.platform === "instagram") {
      await systemPrisma.lead.updateMany({ where: { id: conv.leadId, instagram: null }, data: { instagram: p.username } });
    }
  }
}

/** Suhbatni lidga bog‘lash: shu raqamli lid bor bo‘lsa — unga, aks holda yangi lid (manba: Instagram/Facebook, kanal: direct). */
export async function linkOrCreateLead(conversationId: string, input: { phone: string; name?: string; note?: string }) {
  const conv = await systemPrisma.metaConversation.findUniqueOrThrow({ where: { id: conversationId } });
  if (!conv.centerId) throw new Error("Markaz topilmadi");
  const phone = normalizePhone(input.phone);
  if (phone.replace(/\D/g, "").length < 11) throw new InboxError("Telefon raqam noto‘g‘ri");
  const existing = await systemPrisma.lead.findFirst({ where: { centerId: conv.centerId, phone }, orderBy: { createdAt: "desc" }, select: { id: true } });
  let leadId = existing?.id;
  if (!leadId) {
    const r = await ingestLead({
      centerId: conv.centerId,
      channel: "direct",
      platform: conv.platform === "instagram" ? "instagram" : "messenger",
      externalId: `dm:${conv.platform}:${conv.psid}`,
      name: input.name?.trim() || conv.name || (conv.username ? `@${conv.username}` : null),
      phone,
      note: input.note ? `Direct xabar: ${input.note.slice(0, 500)}` : null,
    });
    leadId = r.leadId;
  }
  if (conv.platform === "instagram" && conv.username) {
    await systemPrisma.lead.updateMany({ where: { id: leadId, instagram: null }, data: { instagram: conv.username } });
  }
  await systemPrisma.metaConversation.update({ where: { id: conv.id }, data: { leadId } });
  return leadId;
}

/** Operator javobi. */
export async function replyToConversation(conversationId: string, userId: string, textIn: string) {
  const text = textIn.trim().slice(0, 1900);
  if (!text) throw new InboxError("Xabar bo‘sh");
  const conv = await systemPrisma.metaConversation.findUniqueOrThrow({ where: { id: conversationId } });
  const page = await systemPrisma.metaPage.findUnique({ where: { pageId: conv.pageId } });
  if (!page?.accessToken || page.status === "DISCONNECTED" || !page.messaging) throw new InboxError("Sahifaning Direct ulanishi o‘chirilgan — Integratsiyalar sahifasida qayta yoqing");
  const since = conv.lastInboundAt ? Date.now() - conv.lastInboundAt.getTime() : Infinity;
  if (since > 7 * 24 * HOUR) throw new InboxError("Mijoz 7 kundan beri yozmagan — Meta qoidasiga ko‘ra javob yuborib bo‘lmaydi. Unga qo‘ng‘iroq qiling.");
  let messageId: string | null = null;
  try {
    const r = await sendPageMessage(page.pageId, openSecret(page.accessToken), conv.psid, text, await ctxForPage(page), since > 24 * HOUR);
    messageId = r.message_id ?? null;
  } catch (e) {
    if (e instanceof MetaApiError && since > 24 * HOUR) {
      throw new InboxError("Oxirgi xabaridan 24 soat o‘tgan: Meta faqat «Human Agent» ruxsati bor ilovaga javob berishga ruxsat beradi. Mijozga qo‘ng‘iroq qiling.");
    }
    throw new InboxError(metaErrorText(e));
  }
  // Echo (webhook) o‘zimiz yozganimizdan oldin kelgan bo‘lsa — mid band, qayta yozmaymiz
  await systemPrisma.metaMessage.create({ data: { conversationId: conv.id, mid: messageId, direction: "out", text, sentById: userId } }).catch((e) => {
    if ((e as { code?: string }).code !== "P2002") throw e;
  });
  await systemPrisma.metaConversation.update({
    where: { id: conv.id },
    data: { lastMessageAt: new Date(), lastText: text.slice(0, 200), unread: 0, ...(conv.assignedToId ? {} : { assignedToId: userId }) },
  });
  await markFirstContact(conv.leadId);
}
