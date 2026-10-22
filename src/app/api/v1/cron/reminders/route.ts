import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { runReminders } from "@/lib/reminders";

/**
 * Tashqi rejalashtiruvchi uchun (bir nechta server nusxasida): har daqiqada chaqiring.
 * Sarlavha: x-cron-secret: $CRON_SECRET. Bitta nusxada server o'zi ham ishga tushiradi (instrumentation.ts).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("x-cron-secret") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
  }
  return NextResponse.json(await runReminders());
}
