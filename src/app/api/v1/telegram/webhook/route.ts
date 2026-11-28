import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { systemPrisma } from "@/lib/db";
import { sendTelegram, sendTelegramMarkup } from "@/lib/telegram";
import { notifyUsers } from "@/lib/notify";
import { afterNewLead } from "@/lib/lead-routing";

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
  if (!chatId) return NextResponse.json({ ok: true });

  // Ariza: foydalanuvchi "Telefon raqamni yuborish" tugmasini bosdi
  if (message?.contact?.phone_number) {
    // Faqat o‘z raqami (tugma orqali) — boshqa odamning kontaktini ulashib lead yaratib bo‘lmaydi
    if (message.contact.user_id == null || message.contact.user_id !== message.from?.id) {
      await sendTelegram(chatId, "Iltimos, «📱 Telefon raqamni yuborish» tugmasi orqali o‘z raqamingizni yuboring.");
      return NextResponse.json({ ok: true });
    }
    await handleLeadContact(chatId, message.contact);
    return NextResponse.json({ ok: true });
  }
  if (!text) return NextResponse.json({ ok: true });

  // Markaz sahifasidan: /start lead_<KOD> — kursga yozilish
  const leadCode = /^\/start\s+lead_([A-Za-z0-9-]{3,12})$/.exec(text)?.[1];
  if (leadCode) {
    const center = await systemPrisma.center.findFirst({ where: { code: leadCode.toUpperCase(), status: "ACTIVE" }, select: { id: true, name: true } });
    if (!center) {
      await sendTelegram(chatId, "Bu o‘quv markazi topilmadi.");
      return NextResponse.json({ ok: true });
    }
    await systemPrisma.telegramLeadSession.upsert({ where: { chatId }, update: { centerId: center.id, createdAt: new Date() }, create: { chatId, centerId: center.id } });
    await sendTelegramMarkup(chatId, `Assalomu alaykum! «${center.name}» kurslariga yozilish uchun telefon raqamingizni yuboring — administrator qo‘ng‘iroq qiladi.`, {
      keyboard: [[{ text: "📱 Telefon raqamni yuborish", request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true,
    });
    return NextResponse.json({ ok: true });
  }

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

/** Kontakt keldi: markaz sessiyasi bo‘yicha lead (TELEGRAM manbasi), operatorlarga xabar. */
async function handleLeadContact(chatId: string, contact: { phone_number: string; first_name?: string; last_name?: string; user_id?: number }) {
  const session = await systemPrisma.telegramLeadSession.findUnique({ where: { chatId } });
  if (!session) {
    await sendTelegram(chatId, "Kursga yozilish uchun markaz sahifasidagi «Telegram orqali yozilish» tugmasini bosing.");
    return;
  }
  const digits = contact.phone_number.replace(/\D/g, "");
  const local = digits.startsWith("998") ? digits.slice(3) : digits;
  const phone = local.length === 9 ? `+998${local}` : `+${digits}`;
  const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ").trim() || "Telegram foydalanuvchisi";
  const recent = await systemPrisma.lead.findFirst({
    where: { centerId: session.centerId, phone, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
    select: { id: true },
  });
  if (!recent) {
    const lead = await systemPrisma.lead.create({ data: { centerId: session.centerId, name, phone, source: "TELEGRAM", status: "NEW", note: "Telegram bot orqali ariza" }, select: { id: true } });
    void afterNewLead(lead.id).catch(() => 0);
    const staff = await systemPrisma.user.findMany({ where: { centerId: session.centerId, isActive: true, role: { in: ["CALL_CENTER", "OWNER"] } }, select: { id: true } });
    await notifyUsers(staff.map((s) => s.id), { type: "NEW_LEAD", title: "Yangi lead (Telegram)", body: `${name} · ${phone}` }).catch(() => 0);
  }
  await systemPrisma.telegramLeadSession.delete({ where: { chatId } }).catch(() => undefined);
  await sendTelegramMarkup(chatId, "✅ Rahmat! Arizangiz qabul qilindi, administrator tez orada qo‘ng‘iroq qiladi.", { remove_keyboard: true });
}
