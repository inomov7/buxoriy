import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { runReminders } from "@/lib/reminders";
import { systemPrisma } from "@/lib/db";
import { CRON_TICK_KEY } from "@/lib/cron-state";
import { isVercel } from "@/lib/runtime";

export const maxDuration = 60;

/**
 * Tashqi rejalashtiruvchi uchun (Vercel, bir nechta server nusxasi): har daqiqada chaqiring.
 * Kalit: `x-cron-secret: $CRON_SECRET` sarlavhasi (cron-job.org) yoki `Authorization: Bearer $CRON_SECRET`
 * (Vercel Cron o‘zi qo‘yadi). Bitta doimiy serverda (VPS/Docker) server o‘zi ham ishga tushiradi (instrumentation.ts).
 */
/** CRON_SECRET qo‘yilmagan Vercel’da — Vercel Cron so‘rovi (user-agent bo‘yicha), 10 daqiqada ko‘pi bilan bir marta. */
async function vercelCronWithoutSecret(req: NextRequest) {
  if (process.env.CRON_SECRET || !isVercel()) return false;
  if (!(req.headers.get("user-agent") ?? "").startsWith("vercel-cron/")) return false;
  const last = await systemPrisma.reminderLog.findUnique({ where: { key: CRON_TICK_KEY }, select: { createdAt: true } }).catch(() => null);
  return !last || Date.now() - last.createdAt.getTime() > 10 * 60_000;
}

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return [req.headers.get("x-cron-secret") ?? "", bearer].some(
    (given) => given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret))
  );
}

async function handle(req: NextRequest) {
  if (!authorized(req) && !(await vercelCronWithoutSecret(req))) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
  return NextResponse.json(await runReminders());
}

export const GET = handle;
export const POST = handle;
