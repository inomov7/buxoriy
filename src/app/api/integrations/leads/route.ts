import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/db";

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

    const body = await req.json();
    const fullName = body.fullName || body.name;
    const phone = body.phone;
    const source = body.source || "WEBSITE";
    const note = body.note || null;
    const idempotencyKey = body.idempotency_key || null;

    if (!fullName || !phone) {
      return NextResponse.json(
        { ok: false, error: "Ism va telefon raqam ko'rsatilishi shart" },
        { status: 400, headers: corsHeaders }
      );
    }

    // Duplicate check — prevent double submissions within 30 seconds
    const cleanPhoneForCheck = phone.trim();
    const recentDuplicate = await prisma.lead.findFirst({
      where: {
        phone: cleanPhoneForCheck,
        createdAt: { gte: new Date(Date.now() - 30 * 1000) }, // last 30 seconds
      },
    });
    if (recentDuplicate) {
      return NextResponse.json({
        ok: true,
        status: "duplicate_filtered",
        leadId: recentDuplicate.id,
      }, { headers: corsHeaders });
    }

    // Map source string to enum
    let leadSource: "INSTAGRAM" | "TELEGRAM" | "PHONE" | "WEBSITE" | "ADVERTISEMENT" | "REFERRAL" | "OTHER" = "WEBSITE";
    const srcLower = (source || "").toLowerCase();
    if (srcLower.includes("instagram")) leadSource = "INSTAGRAM";
    else if (srcLower.includes("telegram")) leadSource = "TELEGRAM";
    else if (srcLower.includes("phone") || srcLower.includes("telefon")) leadSource = "PHONE";
    else if (srcLower.includes("reklam") || srcLower.includes("advert")) leadSource = "ADVERTISEMENT";
    else if (srcLower.includes("tavsiya") || srcLower.includes("referral")) leadSource = "REFERRAL";
    else if (srcLower.includes("website") || srcLower.includes("sayt") || srcLower.includes("landing")) leadSource = "WEBSITE";

    const lead = await prisma.lead.create({
      data: {
        name: fullName,
        phone,
        source: leadSource,
        status: "NEW",
        note,
      },
    });

    return NextResponse.json(
      { ok: true, status: "created", leadId: lead.id },
      { status: 201, headers: corsHeaders }
    );
  } catch (error) {
    console.error("Integration leads POST error:", error);
    return NextResponse.json(
      { ok: false, error: "Lead yaratishda xatolik yuz berdi" },
      { status: 500, headers: corsHeaders }
    );
  }
}
