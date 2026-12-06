import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { checkLimit, hit } from "@/lib/rate-limit";
import { isCenterActive } from "@/lib/tenant";
import { ingestLead } from "@/lib/lead-intake";
import { openSecret } from "@/lib/secret-box";

/**
 * TikTok lid formalari (Instant Form) webhook'i: POST https://<domen>/api/v1/leads/tiktok/<token>
 * TikTok Ads Manager → Leads Center → CRM integratsiyasi → «Custom API with Webhooks» yoki Zapier/Make
 * («TikTok Lead Generation» → Webhook POST) orqali ulanadi.
 * Format moslashuvchan: bitta lid, lidlar massivi, { data: … } / { leads: [...] } o‘rami, javoblar
 * [{ name|field_name|key, value|field_value|values }] ko‘rinishida yoki oddiy maydonlar (name, phone, email…).
 * Imzo siri kiritilgan bo‘lsa — X-TikTok-Signature (HMAC-SHA256, hex) majburiy.
 * Bir xil lead_id qayta kelsa — yangi lid yaratilmaydi.
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "") || null;

const KNOWN = new Set([
  "lead_id", "leadgen_id", "id", "advertiser_id", "advertiser_name", "page_id", "page_name", "form_id", "form_name",
  "ad_id", "ad_name", "adgroup_id", "adgroup_name", "campaign_id", "campaign_name", "create_time", "created_time", "create_timestamp",
  "name", "full_name", "first_name", "last_name", "phone", "phone_number", "email", "course", "note", "comment",
  "fields", "field_data", "lead_data", "user_info", "answers", "form_data", "data", "leads", "event", "event_type", "platform", "source",
]);
const ANSWER_ARRAYS = ["fields", "field_data", "lead_data", "user_info", "answers", "form_data"];

/** Massiv / o‘ram ichidagi lid obyektlari. */
function leadObjects(body: unknown, depth = 0): Obj[] {
  if (depth > 3) return [];
  if (Array.isArray(body)) return body.flatMap((x) => leadObjects(x, depth + 1)).slice(0, 50);
  if (!isObj(body)) return [];
  if (Array.isArray(body.leads)) return leadObjects(body.leads, depth + 1);
  if (isObj(body.data) || Array.isArray(body.data)) {
    const inner = leadObjects(body.data, depth + 1);
    // Tashqi o‘ramdagi kampaniya maydonlari ichkiga ham o‘tadi
    return inner.map((x) => ({ ...Object.fromEntries(Object.entries(body).filter(([k, v]) => k !== "data" && typeof v !== "object")), ...x }));
  }
  return [body];
}

function answersOf(o: Obj) {
  const out: { key: string; value: string }[] = [];
  for (const k of ANSWER_ARRAYS) {
    const arr = o[k];
    if (isObj(arr)) {
      for (const [key, v] of Object.entries(arr)) {
        const value = Array.isArray(v) ? v.map(str).filter(Boolean).join(", ") : str(v);
        if (value) out.push({ key, value: value.slice(0, 500) });
      }
      continue;
    }
    if (!Array.isArray(arr)) continue;
    for (const f of arr) {
      if (!isObj(f)) continue;
      const key = str(f.name) ?? str(f.field_name) ?? str(f.key) ?? str(f.label) ?? str(f.question);
      const raw = f.value ?? f.field_value ?? f.values ?? f.answer;
      const value = Array.isArray(raw) ? raw.map(str).filter(Boolean).join(", ") : str(raw);
      if (key && value) out.push({ key: key.slice(0, 120), value: value.slice(0, 500) });
    }
  }
  for (const [k, v] of Object.entries(o)) {
    if (KNOWN.has(k)) continue;
    const value = str(v);
    if (value) out.push({ key: k, value: value.slice(0, 500) });
  }
  return out;
}

function signatureOk(raw: string, req: NextRequest, secret: string) {
  const header = ["x-tiktok-signature", "tiktok-signature", "x-tt-signature", "x-signature"].map((h) => req.headers.get(h)).find(Boolean);
  if (!header) return false;
  const expected = createHmac("sha256", secret).update(raw, "utf8").digest("hex");
  // "sha256=<hex>", "t=…,s=<hex>" yoki faqat hex
  const candidates = header.split(/[,;\s]+/).map((p) => p.replace(/^(sha256|s|v1|signature)=/i, "").toLowerCase());
  return candidates.some((c) => c.length === expected.length && timingSafeEqual(Buffer.from(c), Buffer.from(expected)));
}

async function settingsFor(token: string) {
  if (!/^[a-f0-9]{40}$/.test(token)) return null;
  return systemPrisma.centerSettings.findFirst({ where: { tiktokWebhookToken: token }, select: { centerId: true, tiktokSecret: true } });
}

/** Ulash paytidagi tekshiruv: ?challenge=… qaytariladi. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const s = await settingsFor((await params).token);
  if (!s?.centerId) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  const challenge = req.nextUrl.searchParams.get("challenge") ?? req.nextUrl.searchParams.get("hub.challenge");
  return challenge ? new NextResponse(challenge.slice(0, 200), { headers: { "Content-Type": "text/plain" } }) : NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const key = `tiktok:${token}`;
  if (checkLimit(key, 600).blocked) return NextResponse.json({ ok: false, error: "Juda ko‘p so‘rov" }, { status: 429 });
  hit(key, 10 * 60_000);
  const s = await settingsFor(token);
  if (!s?.centerId) return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  if (!(await isCenterActive(s.centerId))) return NextResponse.json({ ok: false, error: "Markaz faol emas" }, { status: 403 });

  const raw = await req.text().catch(() => "");
  if (s.tiktokSecret) {
    let secret = "";
    try {
      secret = openSecret(s.tiktokSecret);
    } catch {
      return NextResponse.json({ ok: false, error: "Imzo siri ochilmadi — qayta kiriting" }, { status: 500 });
    }
    if (!signatureOk(raw, req, secret)) return NextResponse.json({ ok: false, error: "invalid signature" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = raw ? JSON.parse(raw) : Object.fromEntries(req.nextUrl.searchParams);
  } catch {
    body = Object.fromEntries(new URLSearchParams(raw));
  }
  const leads = leadObjects(body);
  if (!leads.length) return NextResponse.json({ ok: false, error: "Lid topilmadi" }, { status: 400 });

  const results: { leadId: string; status: string }[] = [];
  for (const o of leads) {
    const answers = answersOf(o);
    const first = (...keys: string[]) => keys.map((k) => str(o[k])).find(Boolean) ?? null;
    const name = first("name", "full_name") ?? ([first("first_name"), first("last_name")].filter(Boolean).join(" ") || null);
    const phone = first("phone", "phone_number");
    if (!name && !phone && !answers.length) continue;
    const t = first("create_time", "created_time", "create_timestamp");
    const at = t ? new Date(/^\d+$/.test(t) ? Number(t) * (t.length <= 10 ? 1000 : 1) : t) : null;
    try {
      const r = await ingestLead({
        centerId: s.centerId,
        channel: "tiktok",
        platform: "tiktok",
        source: "TIKTOK",
        externalId: (() => {
          const id = first("lead_id", "leadgen_id", "id");
          return id ? `tiktok:${id}` : null;
        })(),
        name,
        phone,
        email: first("email"),
        courseHint: first("course"),
        note: first("note", "comment"),
        answers,
        pageId: first("page_id"),
        pageName: first("page_name"),
        formId: first("form_id", "page_id"),
        formName: first("form_name", "page_name"),
        campaignId: first("campaign_id"),
        campaignName: first("campaign_name"),
        adsetId: first("adgroup_id"),
        adsetName: first("adgroup_name"),
        adId: first("ad_id"),
        adName: first("ad_name"),
        submittedAt: at && !Number.isNaN(at.getTime()) ? at : null,
      });
      results.push(r);
    } catch (e) {
      console.error("TikTok lid xatosi:", e);
      return NextResponse.json({ ok: false, error: "Lidni saqlab bo‘lmadi" }, { status: 500 });
    }
  }
  if (!results.length) return NextResponse.json({ ok: false, error: "Ism yoki telefon raqam kerak" }, { status: 400 });
  return NextResponse.json({ ok: true, received: results.length, leads: results }, { status: results.some((r) => r.status === "created") ? 201 : 200 });
}
