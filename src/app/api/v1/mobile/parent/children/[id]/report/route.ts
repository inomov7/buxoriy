import { NextRequest, NextResponse } from "next/server";
import { getMobileParent } from "@/lib/mobile-auth";
import { monthKey, monthlyReport } from "@/lib/growth";
import { monthlyReportPdf } from "@/lib/pdf";
import { getCenterSettings } from "@/lib/center";

/** Ota-ona: farzandning oylik hisoboti. ?month=YYYY-MM, ?format=pdf — PDF fayl. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const parent = await getMobileParent(req);
  if (!parent) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const { id } = await params;
  if (!parent.studentIds.includes(id)) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 403 });
  const month = req.nextUrl.searchParams.get("month") ?? monthKey(new Date());
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Oy noto'g'ri" }, { status: 400 });
  const report = await monthlyReport(id, month);
  if (!report) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  if (req.nextUrl.searchParams.get("format") !== "pdf") return NextResponse.json(report);
  const bytes = await monthlyReportPdf(report, (await getCenterSettings()).centerName);
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="hisobot-${month}.pdf"` },
  });
}
