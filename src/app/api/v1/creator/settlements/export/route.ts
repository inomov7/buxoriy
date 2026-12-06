import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { xlsxResponseHeaders } from "@/lib/data-export";
import { parsePeriod, settlement, SettlementError } from "@/lib/settlement";

/** Markazlar bilan hisob-kitob — Excel. ?from&to */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  let period: { from: Date; to: Date };
  try {
    period = parsePeriod(req.nextUrl.searchParams.get("from"), req.nextUrl.searchParams.get("to"));
  } catch (e) {
    if (e instanceof SettlementError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  const rows = await settlement(period);
  const day = (d: Date) => d.toLocaleDateString("ru-RU");
  const lastDay = new Date(period.to.getTime() - 1);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Hisob-kitob");
  ws.addRow([`Onlayn to‘lovlar hisob-kitobi: ${day(period.from)} — ${day(lastDay)}`]).font = { bold: true };
  ws.addRow([]);
  const header = ws.addRow([
    "Markaz",
    "Kod",
    "To‘lovlar soni",
    "Tushum",
    "Qaytarilgan",
    "Sof tushum",
    "Komissiya %",
    "Komissiya",
    "Markazga tegishli",
    "Davrda o‘tkazilgan",
    "Umumiy qoldiq",
  ]);
  header.font = { bold: true };
  for (const r of rows) {
    ws.addRow([
      r.centerName,
      r.centerCode,
      r.payments,
      r.collected,
      r.refunds,
      r.net,
      r.commissionPercent,
      r.commission,
      r.owed,
      r.paidOut,
      r.balance,
    ]);
  }
  ws.columns.forEach((c, i) => {
    c.width = i === 0 ? 32 : 16;
    if (i >= 3 && i !== 6) c.numFmt = "#,##0";
  });

  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  return new NextResponse(new Uint8Array(bytes), {
    headers: xlsxResponseHeaders(`hisob-kitob-${period.from.toISOString().slice(0, 10)}.xlsx`),
  });
}
