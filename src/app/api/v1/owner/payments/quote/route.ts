import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { quoteFor } from "@/lib/pricing";

/** To‘lov formasi uchun narx hisobi: ?studentId&courseId&tariffId|months → { base, discount, total, ... } */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const sp = req.nextUrl.searchParams;
  const quote = await quoteFor(sp.get("studentId") ?? "", sp.get("courseId") ?? "", {
    tariffId: sp.get("tariffId") || null,
    months: Number(sp.get("months")) || 1,
  });
  if (!quote) return NextResponse.json({ error: "O‘quvchi, kurs yoki tarif topilmadi" }, { status: 404 });
  return NextResponse.json(quote);
}
