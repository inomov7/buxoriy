import { NextRequest, NextResponse } from "next/server";
import type { LeadQuality } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { checkLimit, hit } from "@/lib/rate-limit";
import { isCenterActive } from "@/lib/tenant";
import { normalizePhone } from "@/lib/lead-intake";
import { queueConversion } from "@/lib/meta-conversions";

/**
 * Lid sifatini tashqi tizimdan belgilash: POST https://<domen>/api/v1/leads/quality/<token>
 * (token — universal lid webhook'i yoki admin yaratgan lid API manzili kaliti; Sozlamalar → API havolalari).
 * Tana (JSON yoki form): lid_id | lead_id (CRM id) yoki external_id | leadgen_id (Meta lid) yoki phone,
 *   quality: "qualified" | "unqualified" | "unrated" (yoki sifatli/sifatsiz, true/false, 1/0), reason (ixtiyoriy).
 */
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const json = (b: unknown, status = 200) => NextResponse.json(b, { status, headers: CORS });

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

function parseQuality(v: unknown): LeadQuality | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (["qualified", "sifatli", "true", "1", "yes", "ha", "good"].includes(s)) return "QUALIFIED";
  if (["unqualified", "disqualified", "sifatsiz", "false", "0", "no", "yo'q", "yoq", "bad"].includes(s)) return "UNQUALIFIED";
  if (["unrated", "none", "reset", "baholanmagan"].includes(s)) return "UNRATED";
  return null;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{40}$/.test(token)) return json({ ok: false, error: "not found" }, 404);
  const key = `quality:${token}`;
  if (checkLimit(key, 600).blocked) return json({ ok: false, error: "Juda ko‘p so‘rov" }, 429);
  hit(key, 10 * 60_000);
  // Universal webhook kaliti yoki admin yaratgan faol lid API kaliti
  const settings = await systemPrisma.centerSettings.findUnique({ where: { leadWebhookToken: token }, select: { centerId: true } });
  const apiKey = settings?.centerId ? null : await systemPrisma.leadApiKey.findFirst({ where: { token, isActive: true }, select: { centerId: true } });
  const centerId = settings?.centerId ?? apiKey?.centerId ?? null;
  if (!centerId) return json({ ok: false, error: "not found" }, 404);
  if (!(await isCenterActive(centerId))) return json({ ok: false, error: "Markaz faol emas" }, 403);

  const text = await req.text().catch(() => "");
  let b: Record<string, unknown> = {};
  try {
    b = text.trim().startsWith("{") ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text));
  } catch {
    return json({ ok: false, error: "Noto‘g‘ri so‘rov" }, 400);
  }
  const quality = parseQuality(b.quality ?? b.status ?? b.sifat);
  if (!quality) return json({ ok: false, error: "quality: qualified | unqualified | unrated" }, 400);
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");
  const leadId = str(b.lid_id ?? b.lead_id ?? b.crm_id);
  const externalId = str(b.external_id ?? b.leadgen_id ?? b.meta_lead_id);
  const phone = normalizePhone(str(b.phone));

  const lead =
    (leadId && (await systemPrisma.lead.findFirst({ where: { id: leadId, centerId }, select: { id: true, note: true } }))) ||
    (externalId && (await systemPrisma.leadAdInfo.findUnique({ where: { centerId_externalId: { centerId, externalId } }, select: { lead: { select: { id: true, note: true } } } }))?.lead) ||
    (phone && (await systemPrisma.lead.findFirst({ where: { centerId, phone }, orderBy: { createdAt: "desc" }, select: { id: true, note: true } }))) ||
    null;
  if (!lead) return json({ ok: false, error: "Lid topilmadi" }, 404);

  const reason = str(b.reason ?? b.sabab).slice(0, 200) || null;
  await systemPrisma.lead.update({
    where: { id: lead.id },
    data: {
      quality,
      qualityReason: quality === "UNRATED" ? null : reason,
      qualityAt: quality === "UNRATED" ? null : new Date(),
      qualityById: null,
      note: [lead.note, `🔗 Sifat API: ${quality === "QUALIFIED" ? "Sifatli" : quality === "UNQUALIFIED" ? "Sifatsiz" : "Baho olib tashlandi"}${reason ? ` — ${reason}` : ""}`].filter(Boolean).join("\n").slice(-4000),
    },
  });
  if (quality !== "UNRATED") await queueConversion(lead.id, [quality === "QUALIFIED" ? "QUALIFIED" : "DISQUALIFIED"]).catch(() => 0);
  return json({ ok: true, leadId: lead.id, quality });
}
