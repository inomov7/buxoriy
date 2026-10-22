import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { extendLatestSubscription } from "@/lib/rewards";

/** Promokod qo'llandi (to'lovda chegirma berildi). Bonus kunlar bo'lsa — abonement uzaytiriladi. */
export async function PATCH(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const r = await prisma.promoRedemption.findUnique({ where: { id: (await params).id }, include: { promo: true } });
  if (!r) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  if (r.status === "APPLIED") return NextResponse.json({ success: true, already: true });
  let extendedTo: string | null = null;
  if (r.promo.bonusDays) extendedTo = await extendLatestSubscription(r.studentId, r.promo.bonusDays);
  await prisma.promoRedemption.update({ where: { id: r.id }, data: { status: "APPLIED", appliedAt: new Date() } });
  await audit(session.userId, "PROMO_APPLY", "PromoRedemption", r.id, { newValue: { code: r.promo.code, extendedTo } });
  return NextResponse.json({ success: true, extendedTo });
}
