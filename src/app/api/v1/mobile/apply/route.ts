import { NextRequest, NextResponse } from "next/server";
import { prisma, systemPrisma } from "@/lib/db";
import { DEFAULT_CENTER_ID } from "@/lib/tenant";

// Oddiy IP bo'yicha cheklov (bitta server instansiyasi uchun yetarli)
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.resetAt < now) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("998") ? digits.slice(3) : digits;
  return local.length === 9 ? `+998${local}` : null;
}

/** Mobil ilovadan "Ro'yxatdan o'tish" arizasi — call-center uchun lead yaratadi. */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (rateLimited(ip)) {
      return NextResponse.json(
        { error: "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring" },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
    const phone = typeof body.phone === "string" ? normalizePhone(body.phone) : null;
    const course = typeof body.course === "string" ? body.course.trim().slice(0, 80) : "";

    if (name.length < 2 || !phone) {
      return NextResponse.json(
        { error: "Ism va to'g'ri telefon raqam kiritilishi shart" },
        { status: 400 }
      );
    }

    // Ariza tanlangan o‘quv markaziga tushadi (eski ilova versiyalari — asosiy markazga)
    const center = await systemPrisma.center.findFirst({
      where: {
        status: "ACTIVE",
        ...(typeof body.center_id === "string" && body.center_id
          ? { id: body.center_id }
          : typeof body.center_code === "string" && body.center_code
            ? { code: body.center_code.trim().toUpperCase() }
            : { id: DEFAULT_CENTER_ID }),
      },
      select: { id: true },
    });
    if (!center) return NextResponse.json({ error: "O‘quv markazi topilmadi" }, { status: 404 });

    // Bir kun ichida takroriy ariza — yangisini yaratmaymiz
    const existing = await prisma.lead.findFirst({
      where: { centerId: center.id, phone, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      select: { id: true },
    });
    if (!existing) {
      await prisma.lead.create({
        data: {
          centerId: center.id,
          name,
          phone,
          // Markazning ochiq sahifasidan kelgan ariza — "Sayt" manbasi
          source: body.channel === "web" ? "WEBSITE" : "OTHER",
          status: "NEW",
          note: [body.channel === "web" ? "Markaz sahifasi orqali ariza" : "Mobil ilova orqali ariza", course && `Qiziqqan kurs: ${course}`]
            .filter(Boolean)
            .join(". "),
        },
      });
    }

    return NextResponse.json({ success: true }, { status: existing ? 200 : 201 });
  } catch (error) {
    console.error("Mobile apply error:", error);
    return NextResponse.json({ error: "Arizani yuborishda xatolik yuz berdi" }, { status: 500 });
  }
}
