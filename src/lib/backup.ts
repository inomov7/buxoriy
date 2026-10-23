import { spawn } from "child_process";
import { createWriteStream } from "fs";
import fs from "fs/promises";
import path from "path";
import { systemPrisma } from "@/lib/db";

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
  const target = path.join(BACKUP_DIR, file);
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
    child.on("close", (code) => {
      out.close();
      code === 0 ? resolve() : reject(new Error(stderr.trim() || `pg_dump ${code} kodi bilan tugadi`));
    });
  }).catch(async (e) => {
    await fs.rm(target, { force: true });
    throw e;
  });

  const { size } = await fs.stat(target);
  // Eski nusxalarni tozalash
  const cutoff = Date.now() - KEEP_DAYS * 86_400_000;
  for (const f of await fs.readdir(BACKUP_DIR)) {
    if (!BACKUP_FILE_RE.test(f)) continue;
    const st = await fs.stat(path.join(BACKUP_DIR, f));
    if (st.mtimeMs < cutoff) await fs.rm(path.join(BACKUP_DIR, f), { force: true });
  }
  return { file, size };
}

export async function listBackups() {
  try {
    const files = (await fs.readdir(BACKUP_DIR)).filter((f) => BACKUP_FILE_RE.test(f));
    const rows = await Promise.all(
      files.map(async (f) => {
        const st = await fs.stat(path.join(BACKUP_DIR, f));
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
  if (process.env.BACKUP_ENABLED === "0") return null;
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
    return result;
  } catch (e) {
    lastError = { at: now.toISOString(), message: e instanceof Error ? e.message : String(e) };
    console.error("Zaxira nusxa xatosi:", lastError.message);
    return null;
  }
}
