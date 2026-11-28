import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { metaAppConfig } from "@/lib/meta";
import { handleMetaWebhook, verifyChallenge } from "@/lib/meta-webhook";
import { openSecret } from "@/lib/secret-box";

/**
 * Markazning o‘z Facebook ilovasi uchun webhook: https://<domen>/api/v1/meta/webhook/<token>
 * Verify token va App Secret — Sozlamalar → API havolalari va kalitlar.
 */
async function settingsFor(token: string) {
  if (!/^[a-f0-9]{40}$/.test(token)) return null;
  return systemPrisma.metaSettings.findUnique({ where: { webhookToken: token } });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const s = await settingsFor((await params).token);
  if (!s) return NextResponse.json({ error: "not found" }, { status: 404 });
  return verifyChallenge(req, s.verifyToken);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const s = await settingsFor((await params).token);
  if (!s) return NextResponse.json({ error: "not found" }, { status: 404 });
  let secret: string | null = null;
  try {
    secret = s.appSecret ? openSecret(s.appSecret) : metaAppConfig()?.appSecret ?? null;
  } catch {
    secret = null;
  }
  if (!secret) return NextResponse.json({ error: "App Secret sozlanmagan" }, { status: 404 });
  return handleMetaWebhook(req, secret);
}
