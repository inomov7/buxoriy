import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

/** Promokodlar va faollashtirishlar. */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const [codes, redemptions] = await Promise.all([
    prisma.promoCode.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.promoRedemption.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 300,
      include: {
        promo: { select: { code: true, discountPercent: true, bonusDays: true } },
        student: { select: { id: true, user: { select: { firstName: true, lastName: true, phone: true } } } },
      },
    }),
  ]);
  return NextResponse.json({
    codes,
    redemptions: redemptions.map((r) => ({
      id: r.id,
      code: r.promo.code,
      discountPercent: r.promo.discountPercent,
      bonusDays: r.promo.bonusDays,
      studentId: r.student.id,
      studentName: `${r.student.user.firstName} ${r.student.user.lastName}`,
      phone: r.student.user.phone,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      appliedAt: r.appliedAt?.toISOString() ?? null,
    })),
  });
}

/** Yangi promokod: { code, description?, discountPercent?, bonusDays?, maxUses?, validUntil? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase().replace(/\s+/g, "") : "";
  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) {
    return NextResponse.json({ error: "Kod 3–24 belgi: lotin harf, raqam, - yoki _" }, { status: 400 });
  }
  const int = (v: unknown, min: number, max: number) => {
    if (v === "" || v == null) return null;
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
  };
  const discountPercent = int(body.discountPercent, 1, 100);
  const bonusDays = int(body.bonusDays, 1, 365);
  const maxUses = int(body.maxUses, 1, 100000);
  if (discountPercent === undefined || bonusDays === undefined || maxUses === undefined) {
    return NextResponse.json({ error: "Qiymatlar noto'g'ri" }, { status: 400 });
  }
  if (!discountPercent && !bonusDays) {
    return NextResponse.json({ error: "Chegirma foizi yoki bonus kunlardan birini kiriting" }, { status: 400 });
  }
  const validUntil = typeof body.validUntil === "string" && body.validUntil ? new Date(body.validUntil) : null;
  try {
    const promo = await prisma.promoCode.create({
      data: {
        code,
        description: typeof body.description === "string" ? body.description.trim().slice(0, 200) || null : null,
        discountPercent,
        bonusDays,
        maxUses,
        validUntil: validUntil && !Number.isNaN(validUntil.getTime()) ? validUntil : null,
        createdById: session.userId,
      },
    });
    await audit(session.userId, "PROMO_CREATE", "PromoCode", promo.id, { newValue: { code } });
    return NextResponse.json(promo, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Bu kod allaqachon mavjud" }, { status: 409 });
  }
}
