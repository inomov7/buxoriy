import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { kpiRange, operatorKpi } from "@/lib/operator-kpi";

/** Operatorlar KPI: ?from=YYYY-MM-DD&to=YYYY-MM-DD (standart — joriy oy). */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const { from, to } = kpiRange(req.nextUrl.searchParams);
  return NextResponse.json({ from, to, ...(await operatorKpi(from, to)) });
}

/** Bonus qoidasi: { perStudent (so‘m), percent (0–50) }. */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => null);
  const perStudent = Math.round(Number(body?.perStudent ?? 0));
  const percent = Math.round(Number(body?.percent ?? 0));
  if (!Number.isFinite(perStudent) || perStudent < 0 || perStudent > 100_000_000) return NextResponse.json({ error: "Bonus summasi noto‘g‘ri" }, { status: 400 });
  if (!Number.isInteger(percent) || percent < 0 || percent > 50) return NextResponse.json({ error: "Foiz 0–50" }, { status: 400 });
  const s = await getCenterSettings();
  await prisma.centerSettings.update({ where: { id: s.id }, data: { operatorBonusPerStudent: perStudent, operatorBonusPercent: percent } });
  await audit(session.userId, "OPERATOR_BONUS_RULE", "CenterSettings", s.id, { newValue: { perStudent, percent } });
  return NextResponse.json({ ok: true });
}
