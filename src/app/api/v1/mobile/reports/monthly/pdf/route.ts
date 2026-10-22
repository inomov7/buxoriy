import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { monthKey, monthlyReport } from "@/lib/growth";
import { monthlyReportPdf } from "@/lib/pdf";
import { getCenterSettings } from "@/lib/center";

/** Oylik hisobot PDF (ota-onaga yuborish uchun). */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const month = req.nextUrl.searchParams.get("month") ?? monthKey(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Oy noto'g'ri" }, { status: 400 });
  const report = await monthlyReport(student.id, month);
  if (!report) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  const { centerName } = await getCenterSettings();
  const bytes = await monthlyReportPdf(report, centerName);
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="hisobot-${month}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
