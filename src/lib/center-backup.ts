import { gzipSync } from "zlib";
import { Prisma } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { tenantFilter } from "@/lib/tenant";
import { telegramChats, sendTelegramDocument, isTelegramConfigured } from "@/lib/telegram";
import { tashkentNow } from "@/lib/daily-report";

/**
 * Markazning barcha ma'lumotlari zaxirasi (JSON, gzip bilan siqilgan): markazga tegishli har bir jadval to‘liq.
 * pg_dump talab qilmaydi — Vercel'da ham ishlaydi. Faylda parol xeshlari va shifrlangan kalitlar ham bor:
 * faqat super admin yuklab oladi va maxfiy saqlash kerak.
 */

type Delegate = { findMany: (args: { where: Record<string, unknown>; take: number; skip: number; orderBy?: Record<string, "asc"> }) => Promise<unknown[]> };
const PAGE = 5000;

export async function centerBackup(centerId: string) {
  const models: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const m of Prisma.dmmf.datamodel.models) {
    const where = m.name === "Center" ? { id: centerId } : tenantFilter(m.name, centerId);
    if (!where) continue;
    const key = m.name.charAt(0).toLowerCase() + m.name.slice(1);
    const delegate = (systemPrisma as unknown as Record<string, Delegate>)[key];
    if (!delegate?.findMany) continue;
    const hasId = m.fields.some((f) => f.name === "id");
    const rows: unknown[] = [];
    for (let skip = 0; ; skip += PAGE) {
      const page = await delegate.findMany({ where, take: PAGE, skip, ...(hasId ? { orderBy: { id: "asc" } } : {}) });
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    if (rows.length) {
      models[m.name] = rows;
      counts[m.name] = rows.length;
    }
  }
  const json = JSON.stringify({ format: "edu-crm-backup", version: 1, centerId, exportedAt: new Date().toISOString(), counts, models }, (_k, v) =>
    typeof v === "bigint" ? v.toString() : v
  );
  return { gz: gzipSync(Buffer.from(json, "utf8"), { level: 9 }), counts, rawSize: Buffer.byteLength(json) };
}

export const backupFileName = (centerId: string, ymd = tashkentNow().ymd) => `crm-zaxira-${centerId}-${ymd}.json.gz`;

/** Cron: soat 03:00 dan keyin, kuniga bir marta — yoqilgan markazlarda super admin(lar) Telegram'iga. */
export async function autoBackupToTelegram(now = new Date(), once: (key: string) => Promise<boolean>) {
  if (!isTelegramConfigured()) return 0;
  const { ymd, hm } = tashkentNow(now);
  if (hm < "03:00") return 0;
  const centers = await systemPrisma.centerSettings.findMany({ where: { autoBackupTelegram: true, centerId: { not: null } }, select: { centerId: true, centerName: true } });
  let sent = 0;
  for (const c of centers) {
    if (!(await once(`center-backup:${c.centerId}:${ymd}`))) continue;
    const owners = await systemPrisma.user.findMany({ where: { centerId: c.centerId, role: "OWNER", isActive: true }, select: { id: true } });
    const chats = await telegramChats(owners.map((o) => o.id));
    if (!chats.size) continue;
    try {
      const { gz, counts } = await centerBackup(c.centerId!);
      // Telegram bot 50 MB gacha fayl qabul qiladi
      if (gz.length > 49 * 1024 * 1024) continue;
      const caption = `🗄 ${c.centerName}: ma'lumotlar zaxirasi · ${ymd} · ${(gz.length / 1024 / 1024).toFixed(1)} MB · lidlar ${counts.Lead ?? 0}, o‘quvchilar ${counts.Student ?? 0}, to‘lovlar ${counts.Payment ?? 0}`;
      for (const chat of chats.values()) if (await sendTelegramDocument(chat, backupFileName(c.centerId!, ymd), gz, caption, "application/gzip")) sent++;
    } catch (e) {
      console.error("Markaz zaxirasi xatosi:", e);
    }
  }
  return sent;
}
