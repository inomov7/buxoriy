import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { verifyPassword } from "@/lib/auth";
import { otpChannel } from "@/lib/two-factor";
import { isTelegramConfigured } from "@/lib/telegram";

/** Ikki bosqichli kirish holati (Super admin va Creator). */
export async function GET() {
  const { session, error } = await authorize(["CREATOR", "OWNER"]);
  if (error) return error;
  const user = await systemPrisma.user.findUnique({ where: { id: session.userId }, select: { twoFactorEnabled: true } });
  const link = await systemPrisma.telegramLink.findUnique({ where: { userId: session.userId }, select: { chatId: true } });
  return NextResponse.json({
    enabled: Boolean(user?.twoFactorEnabled),
    channel: await otpChannel(session.userId),
    telegramConfigured: isTelegramConfigured(),
    telegramLinked: Boolean(link?.chatId),
  });
}

/** { enable, password } — parol tasdiqlangach yoqiladi yoki o‘chiriladi. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["CREATOR", "OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const user = await systemPrisma.user.findUnique({ where: { id: session.userId } });
  if (!user || typeof body.password !== "string" || !(await verifyPassword(body.password, user.password))) {
    return NextResponse.json({ error: "Parol noto‘g‘ri" }, { status: 400 });
  }
  const enable = body.enable === true;
  if (enable && !(await otpChannel(user.id))) {
    return NextResponse.json(
      { error: "Kod yuborish uchun avval Telegram’ni ulang (yoki SMS xizmati sozlansin)" },
      { status: 400 }
    );
  }
  await systemPrisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: enable } });
  await audit(user.id, enable ? "TWO_FACTOR_ON" : "TWO_FACTOR_OFF", "User", user.id);
  return NextResponse.json({ enabled: enable });
}
