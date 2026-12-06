import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

/** Markazga alohida komissiya foizi. Body: { centerId, percent: number | null } (null — umumiy stavka) */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));

  let bps: number | null = null;
  if (body.percent !== null && body.percent !== "" && body.percent !== undefined) {
    const pct = Number(String(body.percent).replace(",", "."));
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) {
      return NextResponse.json({ error: "Foiz 0–50 oralig'ida bo'lishi kerak" }, { status: 400 });
    }
    bps = Math.round(pct * 100);
  }
  const center =
    typeof body.centerId === "string"
      ? await systemPrisma.center.findUnique({ where: { id: body.centerId }, select: { id: true, name: true, onlineCommissionBps: true } })
      : null;
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });

  await systemPrisma.center.update({ where: { id: center.id }, data: { onlineCommissionBps: bps } });
  await audit(session.userId, "CENTER_COMMISSION_UPDATE", "Center", center.id, {
    oldValue: { percent: center.onlineCommissionBps != null ? center.onlineCommissionBps / 100 : null },
    newValue: { center: center.name, percent: bps != null ? bps / 100 : null },
  });
  return NextResponse.json({ success: true });
}
