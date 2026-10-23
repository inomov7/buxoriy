import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { systemPrisma } from "@/lib/db";
import { sendTelegram } from "@/lib/telegram";

const safeEqual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Telegram bot webhook. /start <kod> — chatni foydalanuvchiga bog‘laydi, /stop — uzadi.
 * setWebhook'da secret_token = TELEGRAM_WEBHOOK_SECRET bo‘lishi shart.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const given = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || !safeEqual(given, secret)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const update = await req.json().catch(() => null);
  const message = update?.message;
  const chatId = message?.chat?.id != null ? String(message.chat.id) : null;
  const text: string = typeof message?.text === "string" ? message.text.trim() : "";
  if (!chatId || !text) return NextResponse.json({ ok: true });

  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1];
    const link = code ? await systemPrisma.telegramLink.findUnique({ where: { linkCode: code } }) : null;
    if (!link) {
      await sendTelegram(chatId, "Assalomu alaykum! Ulash uchun ilova yoki CRM’dagi «Telegram’ni ulash» tugmasini bosing.");
      return NextResponse.json({ ok: true });
    }
    await systemPrisma.telegramLink.update({
      where: { id: link.id },
      data: { chatId, username: message?.from?.username ?? null, linkCode: null, linkedAt: new Date() },
    });
    const user = await systemPrisma.user.findUnique({ where: { id: link.userId }, select: { firstName: true } });
    await sendTelegram(chatId, `✅ ${user?.firstName ?? ""}, Telegram ulandi. Eslatmalar va hisobotlar shu yerga keladi.`);
  } else if (text === "/stop") {
    await systemPrisma.telegramLink.deleteMany({ where: { chatId } });
    await sendTelegram(chatId, "Eslatmalar to‘xtatildi. Qayta ulash uchun ilovadan foydalaning.");
  }
  return NextResponse.json({ ok: true });
}
