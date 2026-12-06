import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { checkLimit, hit } from "@/lib/rate-limit";
import { isCenterActive } from "@/lib/tenant";
import { ingestLead } from "@/lib/lead-intake";
import { inboundFields, readInbound } from "@/lib/inbound-payload";

/**
 * Universal lid webhook'i: POST https://<domen>/api/v1/leads/inbound/<token>
 * Zapier / Make / Albato / sayt formasi / boshqa CRM uchun. JSON, form yoki query qabul qilinadi.
 * Maydonlar (barchasi ixtiyoriy, kamida ism yoki telefon):
 *   name | full_name | first_name + last_name, phone | phone_number, email, course,
 *   platform | source | utm_source, campaign | campaign_name | utm_campaign, adset | adset_name,
 *   ad | ad_name | utm_content, form | form_name, external_id | leadgen_id | id, note | comment,
 *   field_data: [{ name, values: [] }] (Meta formati) — boshqa maydonlar "javoblar" sifatida saqlanadi.
 * Bir xil external_id qayta yuborilsa — yangi lid yaratilmaydi (xavfsiz qayta yuborish).
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS });

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{40}$/.test(token)) return json({ ok: false, error: "not found" }, 404);
  const key = `inbound:${token}`;
  if (checkLimit(key, 600).blocked) return json({ ok: false, error: "Juda ko‘p so‘rov" }, 429);
  hit(key, 10 * 60_000);

  const settings = await systemPrisma.centerSettings.findUnique({ where: { leadWebhookToken: token }, select: { centerId: true } });
  if (!settings?.centerId) return json({ ok: false, error: "not found" }, 404);
  if (!(await isCenterActive(settings.centerId))) return json({ ok: false, error: "Markaz faol emas" }, 403);

  const { body: b } = await readInbound(req);
  if (!b) return json({ ok: false, error: "Noto‘g‘ri so‘rov" }, 400);
  const fields = inboundFields(b);
  if (!fields) return json({ ok: false, error: "Ism yoki telefon raqam kerak" }, 400);
  try {
    const r = await ingestLead({ centerId: settings.centerId, channel: "webhook", ...fields });
    return json({ ok: true, leadId: r.leadId, status: r.status }, r.status === "created" ? 201 : 200);
  } catch (e) {
    console.error("Inbound lid xatosi:", e);
    return json({ ok: false, error: "Lidni saqlab bo‘lmadi" }, 500);
  }
}
