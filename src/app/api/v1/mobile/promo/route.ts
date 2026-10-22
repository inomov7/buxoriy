import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { hit, checkLimit } from "@/lib/rate-limit";

/** O'quvchining promokodlari. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const items = await prisma.promoRedemption.findMany({
    where: { studentId: student.id },
    orderBy: { createdAt: "desc" },
    include: { promo: { select: { code: true, description: true, discountPercent: true, bonusDays: true } } },
  });
  return NextResponse.json(items);
}

/** { code } — promokodni faollashtirish. Chegirma keyingi to'lovda markaz tomonidan qo'llanadi. */
export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  // Kod taxmin qilinmasin: 15 daqiqada 10 ta urinish
  const key = `promo:${student.id}`;
  if (checkLimit(key, 10).blocked) {
    return NextResponse.json({ error: "Juda ko'p urinish. Keyinroq qayta urinib ko'ring" }, { status: 429 });
  }
  hit(key, 15 * 60 * 1000);
  const body = await req.json().catch(() => ({}));
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  const promo = code ? await prisma.promoCode.findUnique({ where: { code } }) : null;
  if (!promo || !promo.active || (promo.validUntil && promo.validUntil < new Date())) {
    return NextResponse.json({ error: "Promokod topilmadi yoki muddati tugagan" }, { status: 404 });
  }
  if (promo.maxUses != null && promo.usedCount >= promo.maxUses) {
    return NextResponse.json({ error: "Promokod limiti tugagan" }, { status: 400 });
  }
  const existing = await prisma.promoRedemption.findUnique({
    where: { promoId_studentId: { promoId: promo.id, studentId: student.id } },
  });
  if (existing) return NextResponse.json({ error: "Bu promokodni allaqachon faollashtirgansiz" }, { status: 409 });
  const [redemption] = await prisma.$transaction([
    prisma.promoRedemption.create({ data: { promoId: promo.id, studentId: student.id } }),
    prisma.promoCode.update({ where: { id: promo.id }, data: { usedCount: { increment: 1 } } }),
  ]);
  return NextResponse.json(
    {
      id: redemption.id,
      code: promo.code,
      description: promo.description,
      discountPercent: promo.discountPercent,
      bonusDays: promo.bonusDays,
      status: redemption.status,
    },
    { status: 201 }
  );
}
