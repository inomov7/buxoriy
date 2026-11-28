import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { kpiRange, operatorKpi } from "@/lib/operator-kpi";

/** Operatorning o‘z natijasi (joriy oy yoki ?from&to). */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== "CALL_CENTER") return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
  const op = await prisma.callCenterOperator.findUnique({ where: { userId: session.userId }, select: { id: true } });
  if (!op) return NextResponse.json({ error: "Operator profili topilmadi" }, { status: 404 });
  const { from, to } = kpiRange(req.nextUrl.searchParams);
  const r = await operatorKpi(from, to, op.id);
  return NextResponse.json({ from, to, me: r.rows[0] ?? null, bonus: r.bonus });
}
