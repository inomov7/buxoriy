import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/** Faollik: { active } */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const promo = await prisma.promoCode.update({
    where: { id: (await params).id },
    data: { active: body.active === true },
  }).catch(() => null);
  if (!promo) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  return NextResponse.json(promo);
}
