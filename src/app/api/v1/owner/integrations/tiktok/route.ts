import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma, systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { currentCenterId } from "@/lib/tenant";
import { publicBaseUrl } from "@/lib/meta";
import { sealSecret } from "@/lib/secret-box";

const url = (req: NextRequest, token: string | null) => (token ? `${publicBaseUrl(req.nextUrl.origin)}/api/v1/leads/tiktok/${token}` : null);

/** TikTok lid formalari webhook manzili, imzo siri bor-yo‘qligi va oxirgi 7 kunda kelgan lidlar. */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const s = await getCenterSettings(centerId);
  const since = new Date(Date.now() - 7 * 86_400_000);
  const [last7d, lastLead] = await Promise.all([
    prisma.leadAdInfo.count({ where: { channel: "tiktok", createdAt: { gte: since } } }),
    prisma.leadAdInfo.findFirst({ where: { channel: "tiktok" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
  ]);
  return NextResponse.json({ url: url(req, s.tiktokWebhookToken ?? null), secretSet: Boolean(s.tiktokSecret), last7d, lastLeadAt: lastLead?.createdAt ?? null });
}

/** { action: "rotate" } — yangi manzil (eskisi darhol o‘chadi); { action: "secret", secret } — imzo siri (bo‘sh — o‘chirish). */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  await getCenterSettings(centerId);
  const body = (await req.json().catch(() => null)) as { action?: string; secret?: unknown } | null;
  if (body?.action === "rotate") {
    const token = randomBytes(20).toString("hex");
    await systemPrisma.centerSettings.update({ where: { centerId }, data: { tiktokWebhookToken: token } });
    await audit(session.userId, "TIKTOK_WEBHOOK_ROTATE", "CenterSettings", centerId, {});
    return NextResponse.json({ url: url(req, token) });
  }
  if (body?.action === "secret") {
    const secret = typeof body.secret === "string" ? body.secret.trim() : "";
    if (secret && (secret.length < 8 || secret.length > 200)) return NextResponse.json({ error: "Imzo siri 8–200 belgi" }, { status: 400 });
    await systemPrisma.centerSettings.update({ where: { centerId }, data: { tiktokSecret: secret ? sealSecret(secret) : null } });
    await audit(session.userId, "TIKTOK_SECRET_UPDATE", "CenterSettings", centerId, { newValue: { set: Boolean(secret) } });
    return NextResponse.json({ ok: true, secretSet: Boolean(secret) });
  }
  return NextResponse.json({ error: "Amal noto‘g‘ri" }, { status: 400 });
}
