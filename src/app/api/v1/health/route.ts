import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { lastBackupError } from "@/lib/backup";
import { CRON_TICK_KEY } from "@/lib/cron-state";
import { isServerless, isVercel } from "@/lib/runtime";

/**
 * Monitoring: GET /api/v1/health — tashqi uptime xizmati (UptimeRobot va h.k.) shu manzilni tekshiradi.
 * Ommaviy javob faqat holat (ok/xato). `x-health-key: $CRON_SECRET` bilan — batafsil: rejalashtiruvchi,
 * zaxira, Meta lidlar navbati va Conversions API xatolari.
 */
function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("x-health-key");
  if (!secret || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const started = Date.now();
  let db = true;
  try {
    await systemPrisma.$queryRaw`SELECT 1`;
  } catch {
    db = false;
  }
  // Tashqi cron (Vercel / DISABLE_INTERNAL_CRON) — oxirgi ishga tushish bazadan; ichki cron — shu jarayon xotirasidan
  const external = isServerless() || process.env.DISABLE_INTERNAL_CRON === "1";
  const tick = external
    ? db
      ? ((await systemPrisma.reminderLog.findUnique({ where: { key: CRON_TICK_KEY }, select: { createdAt: true } }).catch(() => null))?.createdAt.getTime() ?? null)
      : null
    : ((globalThis as unknown as { __cronTick?: number }).__cronTick ?? null);
  // Server endigina ishga tushgan bo‘lsa (birinchi cron ~15 soniyada) — yolg‘on "o‘chiq" signal bermaslik uchun 2 daqiqa imtiyoz
  // Tashqi cron kechasi siyrakroq ishlaydi (Netlify: 30 daqiqada) — 40 daqiqagacha normal
  // Vercel bepul tarifida cron kuniga bir marta — 26 soatgacha normal
  const limitMin = isVercel() ? 26 * 60 : external ? 40 : 5;
  const cronOk = tick !== null ? Date.now() - tick < limitMin * 60_000 : !external && process.uptime() < 120;
  // Ommaviy holat: baza ishlayapti va cron (agar u hech bo‘lmasa bir marta ishlagan bo‘lsa) kechikmagan.
  // Yangi o‘rnatishda cron hali ishlamagan bo‘lishi mumkin — bu sayt ishlamayapti degani emas (batafsil: cron.ok).
  const ok = db && (cronOk || (external && tick === null));
  if (!authorized(req)) return NextResponse.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });

  const [metaPending, metaFailed, capiFailed, pagesWithError] = db
    ? await Promise.all([
        systemPrisma.metaLeadEvent.count({ where: { status: "PENDING", receivedAt: { lt: new Date(Date.now() - 10 * 60_000) } } }),
        systemPrisma.metaLeadEvent.count({ where: { status: "FAILED" } }),
        systemPrisma.metaConversionEvent.count({ where: { status: "FAILED" } }),
        systemPrisma.metaPage.count({ where: { status: "ERROR" } }),
      ])
    : [null, null, null, null];
  return NextResponse.json(
    {
      ok,
      db,
      cron: { ok: cronOk, lastTickAt: tick ? new Date(tick).toISOString() : null },
      backup: { lastError: lastBackupError() },
      meta: { stuckPending: metaPending, failed: metaFailed, pagesWithError, capiFailed },
      responseMs: Date.now() - started,
    },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
