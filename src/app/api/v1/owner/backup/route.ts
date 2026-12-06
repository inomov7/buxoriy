import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { currentCenterId } from "@/lib/tenant";
import { backupFileName, centerBackup } from "@/lib/center-backup";
import { onVercel } from "@/lib/file-store";
import { isTelegramConfigured, sendTelegramDocument } from "@/lib/telegram";

export const maxDuration = 60;

/**
 * Markaz ma'lumotlari zaxirasi.
 * GET            — barcha ma'lumotlar (JSON.gz) faylini yuklab olish
 * GET ?info=1    — sozlama va holat
 * PUT  { autoBackupTelegram } — har kuni Telegram'ga avtomatik zaxira
 * POST { action: "telegram" } — hozir o‘zingizning Telegram'ingizga yuborish
 */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });

  if (req.nextUrl.searchParams.get("info") === "1") {
    const [s, link] = await Promise.all([getCenterSettings(centerId), systemPrisma.telegramLink.findUnique({ where: { userId: session.userId }, select: { chatId: true } })]);
    return NextResponse.json({
      autoBackupTelegram: s.autoBackupTelegram,
      telegramConfigured: isTelegramConfigured(),
      meTelegramLinked: Boolean(link?.chatId),
      vercel: onVercel(),
    });
  }

  const { gz, counts } = await centerBackup(centerId);
  // Serverless (Vercel/Netlify) funksiya javobi ~4.5–6 MB bilan cheklangan — kattasini Telegram orqali olish kerak
  if (onVercel() && gz.length > 4 * 1024 * 1024) {
    return NextResponse.json({ error: "Zaxira 4 MB dan katta — «Telegram’ga yuborish» tugmasidan foydalaning" }, { status: 413 });
  }
  await audit(session.userId, "DATA_BACKUP", "Center", centerId, { newValue: { size: gz.length, leads: counts.Lead ?? 0 } });
  return new NextResponse(new Uint8Array(gz), {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="${backupFileName(centerId)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  await getCenterSettings(centerId);
  const b = (await req.json().catch(() => null)) as { autoBackupTelegram?: unknown } | null;
  const on = b?.autoBackupTelegram === true;
  await systemPrisma.centerSettings.update({ where: { centerId }, data: { autoBackupTelegram: on } });
  await audit(session.userId, "BACKUP_SETTINGS", "CenterSettings", centerId, { newValue: { autoBackupTelegram: on } });
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const b = (await req.json().catch(() => null)) as { action?: string } | null;
  if (b?.action !== "telegram") return NextResponse.json({ error: "Amal noto‘g‘ri" }, { status: 400 });
  if (!isTelegramConfigured()) return NextResponse.json({ error: "Telegram bot sozlanmagan" }, { status: 400 });
  const link = await systemPrisma.telegramLink.findUnique({ where: { userId: session.userId }, select: { chatId: true } });
  if (!link?.chatId) return NextResponse.json({ error: "Avval Telegram’ingizni ulang (Sozlamalar → Telegram)" }, { status: 400 });
  const { gz, counts } = await centerBackup(centerId);
  if (gz.length > 49 * 1024 * 1024) return NextResponse.json({ error: "Zaxira 50 MB dan katta — Telegram qabul qilmaydi" }, { status: 413 });
  const ok = await sendTelegramDocument(link.chatId, backupFileName(centerId), gz, `🗄 Ma'lumotlar zaxirasi · ${(gz.length / 1024 / 1024).toFixed(1)} MB`, "application/gzip");
  await audit(session.userId, "DATA_BACKUP", "Center", centerId, { newValue: { size: gz.length, via: "telegram", leads: counts.Lead ?? 0 } });
  return ok ? NextResponse.json({ ok: true, size: gz.length }) : NextResponse.json({ error: "Telegram faylni qabul qilmadi" }, { status: 502 });
}
