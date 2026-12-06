import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { globalCommissionBps, parsePeriod, recentPayouts, settlement, SettlementError } from "@/lib/settlement";

/** Markazlar bilan onlayn to'lovlar hisob-kitobi. ?from=YYYY-MM-DD&to=YYYY-MM-DD (standart — joriy oy) */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  try {
    const q = req.nextUrl.searchParams;
    const { from, to } = parsePeriod(q.get("from"), q.get("to"));
    const [rows, payouts, bps] = await Promise.all([settlement({ from, to }), recentPayouts(null), globalCommissionBps()]);
    const sum = (k: "collected" | "refunds" | "net" | "commission" | "owed" | "paidOut" | "balance") =>
      rows.reduce((s, r) => s + r[k], 0);
    return NextResponse.json({
      from: from.toISOString(),
      to: to.toISOString(),
      globalCommissionPercent: bps / 100,
      rows,
      totals: {
        collected: sum("collected"),
        refunds: sum("refunds"),
        net: sum("net"),
        commission: sum("commission"),
        owed: sum("owed"),
        paidOut: sum("paidOut"),
        balance: sum("balance"),
      },
      payouts,
    });
  } catch (e) {
    if (e instanceof SettlementError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
