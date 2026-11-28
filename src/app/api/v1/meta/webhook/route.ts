import { NextRequest, NextResponse } from "next/server";
import { metaAppConfig } from "@/lib/meta";
import { handleMetaWebhook, verifyChallenge } from "@/lib/meta-webhook";

/**
 * Platforma ilovasining webhook manzili (developers.facebook.com → Webhooks → Page → leadgen):
 *   https://<domen>/api/v1/meta/webhook
 * Markaz o‘z ilovasini ishlatsa — uning manzili: /api/v1/meta/webhook/<token> (Sozlamalar → API havolalari).
 */
export async function GET(req: NextRequest) {
  return verifyChallenge(req, process.env.META_WEBHOOK_VERIFY_TOKEN?.trim());
}

export async function POST(req: NextRequest) {
  const app = metaAppConfig();
  if (!app) return NextResponse.json({ error: "not configured" }, { status: 404 });
  return handleMetaWebhook(req, app.appSecret);
}
