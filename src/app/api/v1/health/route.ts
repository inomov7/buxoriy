import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { lastBackupError } from "@/lib/backup";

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
  const tick = (globalThis as unknown as { __cronTick?: number }).__cronTick ?? null;
  const cronOk = process.env.DISABLE_INTERNAL_CRON === "1" || (tick !== null && Date.now() - tick < 5 * 60_000);
  const ok = db && cronOk;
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
