import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { isCenterActive } from "@/lib/tenant";
import { applyCallEvent, parseWebhook } from "@/lib/telephony";

/**
 * OnlinePBX webhook: https://<domen>/api/v1/telephony/onlinepbx/<token>
 * Token markaz sozlamalarida yaratiladi — u markazni aniqlaydi va begona so‘rovlarni to‘sadi.
 * Tana JSON yoki form ko‘rinishida kelishi mumkin. ATS qayta yubormasligi uchun javob doim tez va 200.
 */
async function readBody(req: NextRequest): Promise<Record<string, unknown>> {
  const type = req.headers.get("content-type") ?? "";
  const text = await req.text().catch(() => "");
  if (!text) return Object.fromEntries(req.nextUrl.searchParams);
  if (type.includes("json") || text.trim().startsWith("{")) {
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(text));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const settings = await systemPrisma.centerSettings.findUnique({ where: { pbxWebhookToken: token }, select: { centerId: true } });
  if (!settings?.centerId) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!(await isCenterActive(settings.centerId))) return NextResponse.json({ ok: true, skipped: "center suspended" });

  const ev = parseWebhook(await readBody(req));
  if (!ev) return NextResponse.json({ ok: true, skipped: "unknown event" });
  try {
    const call = await applyCallEvent(settings.centerId, ev);
    return NextResponse.json({ ok: true, id: call?.id ?? null });
  } catch (e) {
    console.error("OnlinePBX webhook xatosi:", e);
    return NextResponse.json({ ok: false });
  }
}

/** ATS panelidagi "tekshirish" GET so‘rovi uchun. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  if (req.nextUrl.searchParams.has("event")) return POST(req, ctx);
  return NextResponse.json({ ok: true });
}
