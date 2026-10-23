import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { centerWorkbook, xlsxResponseHeaders } from "@/lib/data-export";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const center = await systemPrisma.center.findUnique({ where: { id: (await params).id }, select: { id: true, code: true } });
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const bytes = await centerWorkbook(center.id);
  await audit(session.userId, "DATA_EXPORT", "Center", center.id);
  return new NextResponse(new Uint8Array(bytes), { headers: xlsxResponseHeaders(`${center.code}-${new Date().toISOString().slice(0, 10)}.xlsx`) });
}
