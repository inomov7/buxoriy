import type { NextRequest } from "next/server";
import type { IncomingLead } from "@/lib/lead-intake";

/**
 * Tashqi tizimdan kelgan lid ma'lumotini o‘qish (universal webhook va admin yaratgan lid API manzillari uchun umumiy).
 * JSON, form yoki query qabul qilinadi. Maydonlar (barchasi ixtiyoriy, kamida ism yoki telefon):
 *   name | full_name | first_name + last_name, phone | phone_number, email, course,
 *   platform | source | utm_source, campaign | campaign_name | utm_campaign, adset | adset_name,
 *   ad | ad_name | utm_content, form | form_name, external_id | leadgen_id | id, note | comment,
 *   field_data: [{ name, values: [] }] (Meta formati) — boshqa maydonlar "javoblar" sifatida saqlanadi.
 */
const KNOWN = new Set([
  "name", "full_name", "fullname", "fullName", "first_name", "last_name", "phone", "phone_number", "email", "course",
  "platform", "source", "utm_source", "utm_medium", "campaign", "campaign_name", "campaign_id", "utm_campaign",
  "adset", "adset_name", "adset_id", "ad", "ad_name", "ad_id", "utm_content", "utm_term", "form", "form_name", "form_id",
  "external_id", "leadgen_id", "lead_id", "id", "note", "comment", "message", "field_data", "page_id", "page_name", "created_time",
]);

/** Tana matni va o‘qilgan obyekt (imzo tekshiruvi uchun xom matn ham qaytadi). */
export async function readInbound(req: NextRequest): Promise<{ raw: string; body: Record<string, unknown> | null }> {
  const type = req.headers.get("content-type") ?? "";
  const raw = await req.text().catch(() => "");
  if (!raw) return { raw, body: Object.fromEntries(req.nextUrl.searchParams) };
  if (type.includes("json") || /^\s*[[{]/.test(raw)) {
    try {
      const v = JSON.parse(raw);
      return { raw, body: Array.isArray(v) ? (v[0] ?? null) : v && typeof v === "object" ? v : null };
    } catch {
      return { raw, body: null };
    }
  }
  return { raw, body: Object.fromEntries(new URLSearchParams(raw)) };
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "") || null;
const first = (b: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) {
    const v = str(b[k]);
    if (v) return v;
  }
  return null;
};

/** Obyekt → ingestLead maydonlari (markaz va kanal chaqiruvchi tomonidan qo‘shiladi). null — ism ham, telefon ham yo‘q. */
export function inboundFields(b: Record<string, unknown>): Omit<IncomingLead, "centerId" | "channel"> | null {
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
  if (!name && !phone && !answers.length) return null;
  return {
    platform: first(b, "platform", "source"),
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
  };
}
