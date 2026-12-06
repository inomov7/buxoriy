import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { onlinePayments, parsePeriod, recentPayouts, SettlementError } from "@/lib/settlement";

/** Bitta markaz: davrdagi onlayn to'lovlar va o'tkazmalar tarixi. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ centerId: string }> }) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const { centerId } = await ctx.params;
  try {
    const q = req.nextUrl.searchParams;
    const { from, to } = parsePeriod(q.get("from"), q.get("to"));
    const [payments, payouts] = await Promise.all([onlinePayments(centerId, from, to), recentPayouts([centerId])]);
    return NextResponse.json({ payments, payouts });
  } catch (e) {
    if (e instanceof SettlementError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
