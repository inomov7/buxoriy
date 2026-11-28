import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma, systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { currentCenterId } from "@/lib/tenant";
import { publicBaseUrl } from "@/lib/meta";

const url = (req: NextRequest, token: string | null) => (token ? `${publicBaseUrl(req.nextUrl.origin)}/api/v1/leads/inbound/${token}` : null);

/** Universal lid webhook'i manzili va oxirgi 7 kunda u orqali kelgan lidlar soni. */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const s = await getCenterSettings(centerId);
  const last7d = await prisma.leadAdInfo.count({ where: { channel: "webhook", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } });
  return NextResponse.json({ url: url(req, s.leadWebhookToken ?? null), last7d });
}

/** Manzil yaratish yoki yangilash (eski manzil darhol ishlamay qoladi). */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  await getCenterSettings(centerId);
  const token = randomBytes(20).toString("hex");
  await systemPrisma.centerSettings.update({ where: { centerId }, data: { leadWebhookToken: token } });
  await audit(session.userId, "LEAD_WEBHOOK_ROTATE", "CenterSettings", centerId, {});
  return NextResponse.json({ url: url(req, token), last7d: 0 });
}
