import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

type Params = { params: Promise<{ id: string }> };

/** { isActive: false } — so‘rovnomani yopish (javoblar saqlanadi). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const survey = await prisma.survey.findUnique({ where: { id }, select: { id: true } });
  if (!survey) return NextResponse.json({ error: "So‘rovnoma topilmadi" }, { status: 404 });
  const isActive = body.isActive === true;
  await prisma.survey.update({ where: { id }, data: { isActive, closedAt: isActive ? null : new Date() } });
  return NextResponse.json({ ok: true });
}
