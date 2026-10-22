import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { canAccessStudent } from "@/lib/staff-access";
import { monthKey, monthlyReport, reportSummaryText } from "@/lib/growth";
import { monthlyReportPdf } from "@/lib/pdf";
import { getCenterSettings } from "@/lib/center";
import { sendSms, smsStatusLabel } from "@/lib/sms";

const validMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** Oylik hisobot PDF: ?month=YYYY-MM */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  if (!(await canAccessStudent(session, id))) return forbidden();
  const month = req.nextUrl.searchParams.get("month") ?? monthKey(new Date());
  if (!validMonth(month)) return NextResponse.json({ error: "Oy noto'g'ri" }, { status: 400 });
  const report = await monthlyReport(id, month);
  if (!report) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  const bytes = await monthlyReportPdf(report, (await getCenterSettings()).centerName);
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="hisobot-${month}.pdf"` },
  });
}

/** Hisobot qisqachasini SMS qilish: { month, phone? } (standart — o'quvchi raqami). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  if (!(await canAccessStudent(session, id))) return forbidden();
  const body = await req.json().catch(() => ({}));
  const month = typeof body.month === "string" && validMonth(body.month) ? body.month : monthKey(new Date());
  const report = await monthlyReport(id, month);
  if (!report) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  const phone = typeof body.phone === "string" && body.phone.trim() ? body.phone : report.student.phone;
  const text = reportSummaryText(report, (await getCenterSettings()).centerName);
  const result = await sendSms(phone, text, { purpose: "monthly_report", sentById: session.userId });
  await audit(session.userId, "REPORT_SMS", "Student", id, { newValue: { month, status: result.status } });
  const user = await prisma.student.findUnique({ where: { id }, select: { id: true } });
  return NextResponse.json({ sms: smsStatusLabel(result.status), text, ok: Boolean(user) });
}
