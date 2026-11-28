import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { checkLimit, hit } from "@/lib/rate-limit";
import { isCenterActive } from "@/lib/tenant";
import { ingestLead } from "@/lib/lead-intake";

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

const KNOWN = new Set([
  "name", "full_name", "fullname", "fullName", "first_name", "last_name", "phone", "phone_number", "email", "course",
  "platform", "source", "utm_source", "utm_medium", "campaign", "campaign_name", "campaign_id", "utm_campaign",
  "adset", "adset_name", "adset_id", "ad", "ad_name", "ad_id", "utm_content", "utm_term", "form", "form_name", "form_id",
  "external_id", "leadgen_id", "lead_id", "id", "note", "comment", "message", "field_data", "page_id", "page_name", "created_time",
]);

async function readBody(req: NextRequest): Promise<Record<string, unknown> | null> {
  const type = req.headers.get("content-type") ?? "";
  const text = await req.text().catch(() => "");
  if (!text) return Object.fromEntries(req.nextUrl.searchParams);
  if (type.includes("json") || /^\s*[[{]/.test(text)) {
    try {
      const v = JSON.parse(text);
      return Array.isArray(v) ? (v[0] ?? null) : v && typeof v === "object" ? v : null;
    } catch {
      return null;
    }
  }
  return Object.fromEntries(new URLSearchParams(text));
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "") || null;
const first = (b: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) {
    const v = str(b[k]);
    if (v) return v;
  }
  return null;
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{40}$/.test(token)) return json({ ok: false, error: "not found" }, 404);
  const key = `inbound:${token}`;
  if (checkLimit(key, 600).blocked) return json({ ok: false, error: "Juda ko‘p so‘rov" }, 429);
  hit(key, 10 * 60_000);

  const settings = await systemPrisma.centerSettings.findUnique({ where: { leadWebhookToken: token }, select: { centerId: true } });
  if (!settings?.centerId) return json({ ok: false, error: "not found" }, 404);
  if (!(await isCenterActive(settings.centerId))) return json({ ok: false, error: "Markaz faol emas" }, 403);

  const b = await readBody(req);
  if (!b) return json({ ok: false, error: "Noto‘g‘ri so‘rov" }, 400);

  const answers: { key: string; value: string }[] = [];
  if (Array.isArray(b.field_data)) {
    for (const f of b.field_data as { name?: unknown; values?: unknown }[]) {
      const name = str(f?.name);
      const value = Array.isArray(f?.values) ? f.values.map(str).filter(Boolean).join(", ") : str(f?.values);
      if (name && value) answers.push({ key: name, value });
    }
  }
  for (const [k, v] of Object.entries(b)) {
    if (KNOWN.has(k)) continue;
    const value = str(v);
    if (value) answers.push({ key: k, value: value.slice(0, 500) });
  }

  const name = first(b, "name", "full_name", "fullname", "fullName") ?? ([first(b, "first_name"), first(b, "last_name")].filter(Boolean).join(" ") || null);
  const phone = first(b, "phone", "phone_number");
  if (!name && !phone && !answers.length) return json({ ok: false, error: "Ism yoki telefon raqam kerak" }, 400);

  const platform = first(b, "platform", "source");
  try {
    const r = await ingestLead({
      centerId: settings.centerId,
      channel: "webhook",
      platform,
      externalId: first(b, "external_id", "leadgen_id", "lead_id", "id"),
      name,
      phone,
      email: first(b, "email"),
      courseHint: first(b, "course"),
      note: first(b, "note", "comment", "message"),
      answers,
      pageId: first(b, "page_id"),
      pageName: first(b, "page_name"),
      formId: first(b, "form_id"),
      formName: first(b, "form", "form_name"),
      campaignId: first(b, "campaign_id"),
      campaignName: first(b, "campaign", "campaign_name"),
      adsetId: first(b, "adset_id"),
      adsetName: first(b, "adset", "adset_name"),
      adId: first(b, "ad_id"),
      adName: first(b, "ad", "ad_name"),
      utm: { source: first(b, "utm_source"), medium: first(b, "utm_medium"), campaign: first(b, "utm_campaign"), content: first(b, "utm_content"), term: first(b, "utm_term") },
      submittedAt: (() => {
        const t = first(b, "created_time");
        const d = t ? new Date(/^\d+$/.test(t) ? Number(t) * (t.length <= 10 ? 1000 : 1) : t) : null;
        return d && !Number.isNaN(d.getTime()) ? d : null;
      })(),
    });
    return json({ ok: true, leadId: r.leadId, status: r.status }, r.status === "created" ? 201 : 200);
  } catch (e) {
    console.error("Inbound lid xatosi:", e);
    return json({ ok: false, error: "Lidni saqlab bo‘lmadi" }, 500);
  }
}
