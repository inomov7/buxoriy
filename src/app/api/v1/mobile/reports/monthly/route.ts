import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { monthKey, monthlyReport } from "@/lib/growth";

/** Oylik hisobot: ?month=YYYY-MM (standart — joriy oy). */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const month = req.nextUrl.searchParams.get("month") ?? monthKey(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Oy noto'g'ri" }, { status: 400 });
  return NextResponse.json(await monthlyReport(student.id, month));
}
