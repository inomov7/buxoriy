import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

/** "Markazga o'tkazildi" — o'tkazma yozuvi. Body: { centerId, amount, paidAt: "YYYY-MM-DD", note? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  const amount = Math.round(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000_000) {
    return NextResponse.json({ error: "Summa noto'g'ri" }, { status: 400 });
  }
  const m = typeof body.paidAt === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(body.paidAt) : null;
  const paidAt = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
  if (!paidAt || Number.isNaN(paidAt.getTime()) || paidAt.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    return NextResponse.json({ error: "Sana noto'g'ri" }, { status: 400 });
  }
  const center =
    typeof body.centerId === "string"
      ? await systemPrisma.center.findUnique({ where: { id: body.centerId }, select: { id: true, name: true } })
      : null;
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;

  const payout = await systemPrisma.centerPayout.create({
    data: { centerId: center.id, amount, paidAt, note, createdById: session.userId },
  });
  await audit(session.userId, "CENTER_PAYOUT_CREATE", "CenterPayout", payout.id, {
    newValue: { center: center.name, amount, paidAt: paidAt.toISOString().slice(0, 10), note },
  });
  return NextResponse.json({ id: payout.id }, { status: 201 });
}
