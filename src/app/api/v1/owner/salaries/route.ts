import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { monthKey } from "@/lib/growth";
import { monthSalaries } from "@/lib/finance";

/** Ustozlar oyligi: ?month=YYYY-MM — qoida, darslar, o‘quvchilar, tushum va hisoblangan summa. */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const month = req.nextUrl.searchParams.get("month") ?? monthKey(new Date());
  return NextResponse.json({ month, rows: await monthSalaries(month) });
}
