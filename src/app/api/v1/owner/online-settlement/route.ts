import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { onlinePayments, parsePeriod, recentPayouts, settlement, SettlementError } from "@/lib/settlement";

/**
 * Markaz egasi uchun (faqat o'qish): Click/Payme orqali tushgan to'lovlar, platforma komissiyasi,
 * markazga o'tkazilgan summalar va qoldiq. Faqat o'z markazi — centerId sessiyadan olinadi.
 */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 403 });
  try {
    const q = req.nextUrl.searchParams;
    const { from, to } = parsePeriod(q.get("from"), q.get("to"));
    const [[row], payments, payouts] = await Promise.all([
      settlement({ from, to, centerIds: [centerId] }),
      onlinePayments(centerId, from, to),
      recentPayouts([centerId], 50),
    ]);
    if (!row) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
    const { centerId: _id, customCommission: _c, ...summary } = row;
    return NextResponse.json({
      from: from.toISOString(),
      to: to.toISOString(),
      summary,
      payments,
      payouts: payouts.map(({ centerId: _cid, centerName: _cn, ...p }) => p),
    });
  } catch (e) {
    if (e instanceof SettlementError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
