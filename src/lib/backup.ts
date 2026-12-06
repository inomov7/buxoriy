import { spawn } from "child_process";
import { createWriteStream } from "fs";
import fs from "fs/promises";
import path from "path";
import { systemPrisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { isTelegramConfigured, sendTelegram, sendTelegramDocument } from "@/lib/telegram";
import { isServerless } from "@/lib/runtime";

/**
 * Har kuni avtomatik zaxira nusxa (pg_dump, custom format).
 * Sozlash (.env):
 *   BACKUP_DIR               — papka (standart: ./backups)
 *   BACKUP_KEEP_DAYS         — necha kunlik nusxa saqlanadi (standart: 14)
 *   BACKUP_HOUR              — soat nechada olinadi (standart: 3)
 *   BACKUP_DOCKER_CONTAINER  — pg_dump serverda yo‘q bo‘lsa, Postgres konteyneri ichida ishga tushiriladi
 *   BACKUP_ENABLED=0         — o‘chirish
 */
export const BACKUP_DIR = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
const KEEP_DAYS = Number(process.env.BACKUP_KEEP_DAYS || 14);
export const BACKUP_FILE_RE = /^edu_crm_\d{8}_\d{4}\.dump$/;

function dbParts() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  return {
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    host: url.hostname,
    port: url.port || "5432",
    db: url.pathname.replace(/^\//, ""),
  };
}

const stamp = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

/** Zaxira oladi va eskilarini tozalaydi. Fayl nomi va hajmini qaytaradi. */
export async function runBackup(): Promise<{ file: string; size: number }> {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const file = `edu_crm_${stamp(new Date())}.dump`;
  const target = path.join(/*turbopackIgnore: true*/ BACKUP_DIR, file);
  const { user, password, host, port, db } = dbParts();
  const container = process.env.BACKUP_DOCKER_CONTAINER;
  const [cmd, args] = container
    ? ["docker", ["exec", container, "pg_dump", "-U", user, "-Fc", db]]
    : [process.env.PG_DUMP_PATH || "pg_dump", ["-h", host, "-p", port, "-U", user, "-Fc", db]];

  await new Promise<void>((resolve, reject) => {
    const child = spawn(cmd, args, { env: { ...process.env, PGPASSWORD: password } });
    const out = createWriteStream(target);
    let stderr = "";
    child.stdout.pipe(out);
    child.stderr.on("data", (d) => (stderr += String(d)));
    child.on("error", reject);
    out.on("error", reject);
    // Natija fayl diskka to‘liq yozilib yopilgandan keyingina beriladi (hajm va tozalash to‘g‘ri bo‘lishi uchun)
    let exitCode: number | null = null;
    let fileClosed = false;
    const settle = () => {
      if (exitCode === null || !fileClosed) return;
      if (exitCode === 0) resolve();
      else reject(new Error(stderr.trim() || `pg_dump ${exitCode} kodi bilan tugadi`));
    };
    out.on("close", () => {
      fileClosed = true;
      settle();
    });
    child.on("close", (code) => {
      exitCode = code ?? -1;
      settle();
    });
  }).catch(async (e) => {
    await fs.rm(target, { force: true });
    throw e;
  });

  const { size } = await fs.stat(target);
  // Eski nusxalarni tozalash
  const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
  for (const f of await fs.readdir(/*turbopackIgnore: true*/ BACKUP_DIR)) {
    if (!BACKUP_FILE_RE.test(f)) continue;
    const st = await fs.stat(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ BACKUP_DIR, f));
    if (st.mtimeMs < cutoff) await fs.rm(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ BACKUP_DIR, f), { force: true });
  }
  return { file, size };
}

export async function listBackups() {
  try {
    const files = (await fs.readdir(/*turbopackIgnore: true*/ BACKUP_DIR)).filter((f) => BACKUP_FILE_RE.test(f));
    const rows = await Promise.all(
      files.map(async (f) => {
        const st = await fs.stat(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ BACKUP_DIR, f));
        return { file: f, size: st.size, createdAt: st.mtime.toISOString() };
      })
    );
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

let lastError: { at: string; message: string } | null = null;
export const lastBackupError = () => lastError;

/** Rejalashtiruvchidan: kuniga bir marta, BACKUP_HOUR soatidan keyin. */
export async function dailyBackup(now = new Date()) {
  // Vercel’da pg_dump yo‘q — markazlar zaxirasi JSON ko‘rinishida (center-backup.ts)
  if (process.env.BACKUP_ENABLED === "0" || isServerless()) return null;
  if (now.getHours() < Number(process.env.BACKUP_HOUR || 3)) return null;
  const key = `backup:${now.toISOString().slice(0, 10)}`;
  try {
    await systemPrisma.reminderLog.create({ data: { key } });
  } catch {
    return null; // bugun olingan
  }
  try {
    const result = await runBackup();
    lastError = null;
    await sendOffsite(result.file, result.size).catch((e) => alertBackup(`Zaxira Telegram'ga yuborilmadi: ${e instanceof Error ? e.message : e}`));
    return result;
  } catch (e) {
    lastError = { at: now.toISOString(), message: e instanceof Error ? e.message : String(e) };
    console.error("Zaxira nusxa xatosi:", lastError.message);
    await alertBackup(`Kunlik zaxira olinmadi: ${lastError.message}`).catch(() => 0);
    return null;
  }
}

const TELEGRAM_LIMIT = 49 * 1024 * 1024;

/**
 * Server buzilsa ham nusxa yo‘qolmasin: BACKUP_TELEGRAM_CHAT_ID (shaxsiy chat yoki yopiq kanal) ga yuboriladi.
 * Telegram bot fayl chegarasi ~50 MB — kattaroq bo‘lsa ogohlantiriladi (boshqa joyga ko‘chirish kerak).
 */
async function sendOffsite(file: string, size: number) {
  const chat = process.env.BACKUP_TELEGRAM_CHAT_ID?.trim();
  if (!chat || !isTelegramConfigured()) return;
  if (size > TELEGRAM_LIMIT) {
    await alertBackup(`Zaxira ${Math.round(size / 1024 / 1024)} MB — Telegram chegarasidan katta, nusxani boshqa joyga ko‘chiring`);
    return;
  }
  const bytes = await fs.readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ BACKUP_DIR, file));
  const ok = await sendTelegramDocument(chat, file, bytes, `🗄 CRM zaxira nusxasi · ${(size / 1024 / 1024).toFixed(1)} MB`, "application/octet-stream");
  if (!ok) throw new Error("Telegram faylni qabul qilmadi");
}

/** Zaxira muammosi — platforma egasiga (Creator) va zaxira chatiga xabar. */
async function alertBackup(text: string) {
  const creators = await systemPrisma.user.findMany({ where: { role: "CREATOR", isActive: true }, select: { id: true } });
  await notifyUsers(creators.map((c) => c.id), { type: "ADMIN_MESSAGE", title: "Zaxira nusxa muammosi", body: text.slice(0, 240) }).catch(() => 0);
  const chat = process.env.BACKUP_TELEGRAM_CHAT_ID?.trim();
  if (chat) await sendTelegram(chat, `⚠️ ${text}`).catch(() => false);
}
