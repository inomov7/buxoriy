import { NextRequest, NextResponse } from "next/server";
import { WebhookReceiver } from "livekit-server-sdk";
import { applyEgressInfo } from "@/lib/recording";

/**
 * LiveKit webhook (Cloud → Settings → Webhooks: https://<domen>/api/v1/livekit/webhook).
 * Hozircha faqat dars yozuvlari uchun: egress tugaganda fayl havolasi va davomiyligi saqlanadi.
 * Webhook sozlanmasa ham yozuvlar ro'yxat ochilganda LiveKit'dan so'rab yangilanadi.
 */
export async function POST(req: NextRequest) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!apiKey || !apiSecret) {
    return NextResponse.json({ error: "LiveKit sozlanmagan" }, { status: 503 });
  }

  const body = await req.text();
  let event;
  try {
    event = await new WebhookReceiver(apiKey, apiSecret).receive(body, req.headers.get("authorization") ?? undefined);
  } catch {
    return NextResponse.json({ error: "Imzo noto'g'ri" }, { status: 401 });
  }

  try {
    if ((event.event === "egress_updated" || event.event === "egress_ended") && event.egressInfo) {
      await applyEgressInfo(event.egressInfo);
    }
  } catch (e) {
    console.error("LiveKit webhook error:", e);
    return NextResponse.json({ error: "Qayta ishlashda xato" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
