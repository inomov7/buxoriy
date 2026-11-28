import { randomBytes } from "crypto";
import { systemPrisma } from "@/lib/db";

/**
 * Telegram bot — eslatmalar, ota-onaga hisobot va kirish kodlari uchun (SMS'dan arzon).
 * Sozlash (.env): TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, TELEGRAM_WEBHOOK_SECRET.
 * Webhook: https://<domen>/api/v1/telegram/webhook (setWebhook'da secret_token = TELEGRAM_WEBHOOK_SECRET).
 */
const API = "https://api.telegram.org";

export function isTelegramConfigured() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME);
}

async function call(method: string, body: Record<string, unknown> | FormData) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  try {
    const res = await fetch(`${API}/bot${token}/${method}`, {
      method: "POST",
      ...(body instanceof FormData
        ? { body }
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    return res.ok;
  } catch (e) {
    console.error("Telegram xatosi:", e);
    return false;
  }
}

export function sendTelegram(chatId: string, text: string) {
  return call("sendMessage", { chat_id: chatId, text, disable_web_page_preview: true });
}

/** Xabar + tugmalar (masalan, "Telefon raqamni yuborish" — request_contact). */
export function sendTelegramMarkup(chatId: string, text: string, replyMarkup: Record<string, unknown>) {
  return call("sendMessage", { chat_id: chatId, text, reply_markup: replyMarkup, disable_web_page_preview: true });
}

/** Markaz sahifasidagi "Telegram orqali yozilish" havolasi: t.me/<bot>?start=lead_<KOD>. */
export function telegramLeadLink(centerCode: string) {
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  return bot ? `https://t.me/${bot.replace(/^@/, "")}?start=lead_${centerCode}` : null;
}

export function sendTelegramDocument(chatId: string, fileName: string, bytes: Uint8Array, caption?: string, mime = "application/pdf") {
  const form = new FormData();
  form.set("chat_id", chatId);
  if (caption) form.set("caption", caption);
  form.set("document", new Blob([Buffer.from(bytes)], { type: mime }), fileName);
  return call("sendDocument", form);
}

/** Foydalanuvchilarning ulangan Telegram chatlari (userId → chatId). */
export async function telegramChats(userIds: string[]) {
  if (!isTelegramConfigured() || userIds.length === 0) return new Map<string, string>();
  const links = await systemPrisma.telegramLink.findMany({
    where: { userId: { in: userIds }, chatId: { not: null } },
    select: { userId: true, chatId: true },
  });
  return new Map(links.map((l) => [l.userId, l.chatId as string]));
}

/** Matnni Telegram ulangan foydalanuvchilarga yuboradi; yuborilganlar sonini qaytaradi. */
export async function telegramToUsers(userIds: string[], text: string) {
  const chats = await telegramChats(userIds);
  let sent = 0;
  for (const chatId of chats.values()) if (await sendTelegram(chatId, text)) sent++;
  return sent;
}

/** Ulash havolasi: t.me/<bot>?start=<kod>. Bot /start KOD ni olganda chat foydalanuvchiga bog‘lanadi. */
export async function telegramLinkUrl(userId: string) {
  const code = randomBytes(12).toString("base64url");
  await systemPrisma.telegramLink.upsert({
    where: { userId },
    create: { userId, linkCode: code },
    update: { linkCode: code },
  });
  return `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${code}`;
}
