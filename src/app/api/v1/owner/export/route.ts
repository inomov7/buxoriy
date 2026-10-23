import { NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { currentCenterId } from "@/lib/tenant";
import { centerWorkbook, xlsxResponseHeaders } from "@/lib/data-export";

/** Markazning barcha ma'lumotlari Excel faylda (o‘quvchilar, guruhlar, to‘lovlar, davomat...). */
export async function GET() {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz aniqlanmadi" }, { status: 400 });
  const bytes = await centerWorkbook(centerId);
  await audit(session.userId, "DATA_EXPORT", "Center", centerId);
  return new NextResponse(new Uint8Array(bytes), {
    headers: xlsxResponseHeaders(`markaz-malumotlari-${new Date().toISOString().slice(0, 10)}.xlsx`),
  });
}
