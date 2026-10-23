import { NextRequest, NextResponse } from "next/server";
import { getMobileParent } from "@/lib/mobile-auth";
import { childSummary } from "@/lib/parents";

/** Ota-ona: farzandlari ro‘yxati — guruh, davomat, baho, abonement, oxirgi to‘lov. */
export async function GET(req: NextRequest) {
  const parent = await getMobileParent(req);
  if (!parent) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const children = (await Promise.all(parent.studentIds.map(childSummary))).filter(Boolean);
  return NextResponse.json(children);
}
