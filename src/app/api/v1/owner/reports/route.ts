import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { xlsxResponseHeaders } from "@/lib/data-export";
import { buildReport, reportWorkbook, REPORT_TYPES, type ReportType } from "@/lib/reports";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** ?type=revenue|attendance|leads|students|debts&from=YYYY-MM-DD&to=YYYY-MM-DD&courseId&branchId&teacherId&format=xlsx */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type") as ReportType;
  if (!(type in REPORT_TYPES)) return NextResponse.json({ error: "Hisobot turini tanlang" }, { status: 400 });
  const today = new Date().toISOString().slice(0, 10);
  const fromS = DATE.test(sp.get("from") ?? "") ? sp.get("from")! : `${today.slice(0, 8)}01`;
  const toS = DATE.test(sp.get("to") ?? "") ? sp.get("to")! : today;
  const from = new Date(`${fromS}T00:00:00`);
  const to = new Date(`${toS}T00:00:00`);
  if (from > to || to.getTime() - from.getTime() > 366 * 86_400_000) return NextResponse.json({ error: "Davr noto‘g‘ri (ko‘pi bilan 1 yil)" }, { status: 400 });
  const opt = (k: string) => sp.get(k) || undefined;
  const report = await buildReport(type, { from, to, courseId: opt("courseId"), branchId: opt("branchId"), teacherId: opt("teacherId") });
  const period = type === "debts" ? `holat: ${today}` : `${fromS} — ${toS}`;

  if (sp.get("format") === "xlsx") {
    await audit(session.userId, "REPORT_EXPORT", "Report", type, { newValue: { from: fromS, to: toS } });
    return new NextResponse(new Uint8Array(await reportWorkbook(report, period)), { headers: xlsxResponseHeaders(`${type}-${fromS}-${toS}.xlsx`) });
  }
  return NextResponse.json({ ...report, period, total: report.rows.length, rows: report.rows.slice(0, 300) });
}
