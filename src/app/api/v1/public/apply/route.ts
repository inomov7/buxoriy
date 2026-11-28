import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { checkLimit, clientIp, hit } from "@/lib/rate-limit";
import { ingestLead } from "@/lib/lead-intake";

/**
 * Markazning ochiq sahifasidan (/c/<KOD>) ariza: { center_code, name, phone, course?, utm_* }.
 * Lid "Sayt" manbali bo‘lib yaratiladi (UTM saqlanadi), takroriy arizalar eski lidga qo‘shiladi.
 */
export async function POST(req: NextRequest) {
  try {
    const key = `apply:${clientIp(req)}`;
    if (checkLimit(key, 5).blocked) {
      return NextResponse.json({ error: "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring" }, { status: 429 });
    }

    const body = await req.json().catch(() => ({}));
    const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) || null : null);
    const name = str(body.name, 80) ?? "";
    const digits = typeof body.phone === "string" ? body.phone.replace(/\D/g, "") : "";
    const local = digits.startsWith("998") ? digits.slice(3) : digits;
    if (name.length < 2 || local.length !== 9) {
      return NextResponse.json({ error: "Ism va to'g'ri telefon raqam kiritilishi shart" }, { status: 400 });
    }
    // Har bir urinish hisoblanadi — markaz kodlarini taxmin qilib ko‘rish cheklanadi
    hit(key, 60 * 60_000);

    const center = await systemPrisma.center.findFirst({
      where: { code: String(body.center_code ?? "").trim().toUpperCase(), status: "ACTIVE" },
      select: { id: true },
    });
    if (!center) return NextResponse.json({ error: "O‘quv markazi topilmadi" }, { status: 404 });

    const r = await ingestLead({
      centerId: center.id,
      channel: "website",
      platform: "website",
      name,
      phone: `+998${local}`,
      courseHint: str(body.course, 80),
      note: "Markaz sahifasi orqali ariza",
      utm: { source: str(body.utm_source, 100), medium: str(body.utm_medium, 100), campaign: str(body.utm_campaign, 200), content: str(body.utm_content, 200), term: str(body.utm_term, 200) },
    });
    return NextResponse.json({ success: true }, { status: r.status === "created" ? 201 : 200 });
  } catch (error) {
    console.error("Public apply error:", error);
    return NextResponse.json({ error: "Arizani yuborishda xatolik yuz berdi" }, { status: 500 });
  }
}
