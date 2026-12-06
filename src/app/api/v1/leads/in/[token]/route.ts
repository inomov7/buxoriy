import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { checkLimit, hit } from "@/lib/rate-limit";
import { isCenterActive } from "@/lib/tenant";
import { ingestLead } from "@/lib/lead-intake";
import { inboundFields, readInbound } from "@/lib/inbound-payload";
import { openSecret } from "@/lib/secret-box";

/**
 * Admin yaratgan lid API manzili: POST https://<domen>/api/v1/leads/in/<token>
 * (Sozlamalar → Lid API manzillari). Har manzilning o‘z nomi, manbasi (Instagram, Facebook, TikTok, sayt…)
 * va ixtiyoriy kursi bor — kelgan lid shularga avtomatik bog‘lanadi.
 * Maydonlar universal webhook bilan bir xil (name, phone, campaign, form, external_id, field_data, utm_* …).
 * Imzo siri berilgan bo‘lsa — X-Signature: HMAC-SHA256(xom tana, sir) hex majburiy.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Signature",
};
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS });

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

async function keyFor(token: string) {
  if (!/^[a-f0-9]{40}$/.test(token)) return null;
  const key = await systemPrisma.leadApiKey.findFirst({ where: { token } });
  return key?.centerId && key.isActive ? key : null;
}

/** Ulanishni tekshirish: ?challenge=… qaytariladi, aks holda manzil nomi. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const key = await keyFor((await params).token);
  if (!key) return json({ ok: false, error: "not found" }, 404);
  const challenge = req.nextUrl.searchParams.get("challenge") ?? req.nextUrl.searchParams.get("hub.challenge");
  if (challenge) return new NextResponse(challenge.slice(0, 200), { headers: { "Content-Type": "text/plain", ...CORS } });
  return json({ ok: true, name: key.name });
}

function signatureOk(raw: string, header: string | null, secret: string) {
  if (!header) return false;
  const expected = createHmac("sha256", secret).update(raw, "utf8").digest("hex");
  const got = header.replace(/^sha256=/i, "").trim().toLowerCase();
  return got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const limitKey = `lead-api:${token}`;
  if (checkLimit(limitKey, 600).blocked) return json({ ok: false, error: "Juda ko‘p so‘rov" }, 429);
  hit(limitKey, 10 * 60_000);

  const key = await keyFor(token);
  if (!key) return json({ ok: false, error: "not found" }, 404);
  if (!(await isCenterActive(key.centerId!))) return json({ ok: false, error: "Markaz faol emas" }, 403);

  const { raw, body } = await readInbound(req);
  if (key.secret) {
    let secret = "";
    try {
      secret = openSecret(key.secret);
    } catch {
      return json({ ok: false, error: "Imzo siri ochilmadi — qayta kiriting" }, 500);
    }
    if (!signatureOk(raw, req.headers.get("x-signature"), secret)) return json({ ok: false, error: "invalid signature" }, 401);
  }
  if (!body) return json({ ok: false, error: "Noto‘g‘ri so‘rov" }, 400);
  const fields = inboundFields(body);
  if (!fields) return json({ ok: false, error: "Ism yoki telefon raqam kerak" }, 400);

  try {
    const r = await ingestLead({
      ...fields,
      centerId: key.centerId!,
      channel: "api",
      apiKeyId: key.id,
      // Manba va kurs — API sozlamasidan (manba "Boshqa" bo‘lsa — tanadagi platform/source bo‘yicha)
      source: key.source !== "OTHER" ? key.source : null,
      courseId: key.courseId,
      platform: fields.platform ?? key.source.toLowerCase(),
      // Hisobotda qaysi API'dan kelgani ko‘rinsin
      formName: fields.formName ?? key.name,
      externalId: fields.externalId ? `api:${key.id}:${fields.externalId}` : null,
    });
    if (r.status !== "exists") {
      await systemPrisma.leadApiKey.update({ where: { id: key.id }, data: { leadCount: { increment: 1 }, lastLeadAt: new Date() } });
    }
    return json({ ok: true, leadId: r.leadId, status: r.status }, r.status === "created" ? 201 : 200);
  } catch (e) {
    console.error("Lid API xatosi:", e);
    return json({ ok: false, error: "Lidni saqlab bo‘lmadi" }, 500);
  }
}
