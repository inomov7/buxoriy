import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { DEFAULT_CENTER_ID } from "@/lib/tenant";
import { ingestLead } from "@/lib/lead-intake";

const VALID_API_KEYS = [
  process.env.INTEGRATION_API_KEY,
].filter((k): k is string => !!k);

function isValidApiKey(provided: string | null): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  return VALID_API_KEYS.some((key) => {
    const b = Buffer.from(key);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-API-Key, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  try {
    const apiKey =
      req.headers.get("x-api-key") ||
      req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      null;
    if (!isValidApiKey(apiKey)) {
      return NextResponse.json(
        { ok: false, error: "API kalit noto'g'ri yoki ko'rsatilmagan" },
        { status: 401, headers: corsHeaders }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false, error: "Noto‘g‘ri so‘rov" }, { status: 400, headers: corsHeaders });
    }
    const fullName = typeof (body.fullName ?? body.name) === "string" ? String(body.fullName ?? body.name) : "";
    const phone = typeof body.phone === "string" ? body.phone : "";
    if (!fullName.trim() || !phone.trim()) {
      return NextResponse.json(
        { ok: false, error: "Ism va telefon raqam ko'rsatilishi shart" },
        { status: 400, headers: corsHeaders }
      );
    }

    // Eski global kalit bitta markaz uchun ishlaydi (INTEGRATION_CENTER_ID, standart — asosiy markaz).
    // Yangi ulanishlar uchun markazning o‘z manzili: Sozlamalar → Integratsiyalar → Universal webhook.
    const result = await ingestLead({
      centerId: process.env.INTEGRATION_CENTER_ID?.trim() || DEFAULT_CENTER_ID,
      channel: "webhook",
      platform: typeof body.source === "string" ? body.source : "website",
      externalId: typeof body.idempotency_key === "string" ? body.idempotency_key : null,
      name: fullName,
      phone,
      note: typeof body.note === "string" ? body.note : null,
    });

    return NextResponse.json(
      { ok: true, status: result.status === "created" ? "created" : "duplicate_filtered", leadId: result.leadId },
      { status: result.status === "created" ? 201 : 200, headers: corsHeaders }
    );
  } catch (error) {
    console.error("Integration leads POST error:", error);
    return NextResponse.json(
      { ok: false, error: "Lead yaratishda xatolik yuz berdi" },
      { status: 500, headers: corsHeaders }
    );
  }
}
