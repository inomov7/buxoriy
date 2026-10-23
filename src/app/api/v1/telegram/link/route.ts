import { NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { isTelegramConfigured, telegramLinkUrl } from "@/lib/telegram";

/** Telegram ulanish holati (CRM cookie yoki ilova tokeni bilan). */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const link = await systemPrisma.telegramLink.findUnique({ where: { userId: session.userId } });
  return NextResponse.json({
    configured: isTelegramConfigured(),
    linked: Boolean(link?.chatId),
    username: link?.username ?? null,
  });
}

/** Ulash havolasi: t.me/<bot>?start=<kod> — foydalanuvchi botda Start bosadi. */
export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  if (!isTelegramConfigured()) {
    return NextResponse.json({ error: "Telegram bot hali sozlanmagan" }, { status: 503 });
  }
  return NextResponse.json({ url: await telegramLinkUrl(session.userId) });
}

export async function DELETE() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  await systemPrisma.telegramLink.deleteMany({ where: { userId: session.userId } });
  await systemPrisma.user.updateMany({ where: { id: session.userId }, data: { twoFactorEnabled: false } });
  return NextResponse.json({ success: true });
}
