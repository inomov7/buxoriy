import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { ensureReferralCode } from "@/lib/growth";
import { normalizeUzPhone } from "@/lib/sms";
import { getCenterSettings } from "@/lib/center";

const REWARD_DAYS = 7;

/** Taklif kodi, ulashish matni va taklif qilinganlar ro'yxati. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const code = await ensureReferralCode(student.id);
  const { centerName, phone } = await getCenterSettings();
  const items = await prisma.referral.findMany({ where: { referrerId: student.id }, orderBy: { createdAt: "desc" } });
  return NextResponse.json({
    code,
    rewardDays: REWARD_DAYS,
    shareText:
      `${centerName}da men bilan birga o'qing! Ro'yxatdan o'tishda taklif kodimni ayting: ${code}.` +
      (phone ? ` Telefon: ${phone}.` : "") +
      ` Siz o'qishga kirsangiz, menga ${REWARD_DAYS} kun bepul dars beriladi.`,
    referrals: items.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone.replace(/(\+998\d{2})\d{3}(\d{4})/, "$1***$2"),
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

/** { name, phone } — do'stni taklif qilish: CRM'da lid yaratiladi. */
export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const digits = typeof body.phone === "string" ? normalizeUzPhone(body.phone) : null;
  if (name.length < 2 || !digits) return NextResponse.json({ error: "Ism va telefon raqamni to'g'ri kiriting" }, { status: 400 });
  const phone = `+${digits}`;
  if (phone === student.user.phone) return NextResponse.json({ error: "O'zingizni taklif qila olmaysiz" }, { status: 400 });

  const already = await prisma.user.findFirst({ where: { phone, role: "STUDENT" }, select: { id: true } });
  if (already) return NextResponse.json({ error: "Bu raqam allaqachon o'quvchi sifatida ro'yxatda" }, { status: 409 });
  const count = await prisma.referral.count({
    where: { referrerId: student.id, createdAt: { gte: new Date(Date.now() - 86_400_000) } },
  });
  if (count >= 10) return NextResponse.json({ error: "Bir kunda 10 tadan ko'p taklif yuborib bo'lmaydi" }, { status: 429 });

  const code = await ensureReferralCode(student.id);
  let leadId: string | null = null;
  try {
    const lead = await prisma.lead.create({
      data: {
        name,
        phone,
        source: "REFERRAL",
        note: `Taklif: ${student.user.firstName} ${student.user.lastName} (kod ${code})`,
      },
    });
    leadId = lead.id;
  } catch (e) {
    console.error("Referral lead create error:", e);
  }
  try {
    const referral = await prisma.referral.create({
      data: { referrerId: student.id, name, phone, leadId },
    });
    return NextResponse.json({ id: referral.id, status: referral.status }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Bu do'stingizni allaqachon taklif qilgansiz" }, { status: 409 });
  }
}
