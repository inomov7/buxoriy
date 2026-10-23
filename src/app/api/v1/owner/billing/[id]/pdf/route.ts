import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { invoicePdf } from "@/lib/center-billing";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  const invoice = await systemPrisma.centerInvoice.findFirst({ where: { id: (await params).id, centerId: centerId ?? "-" }, include: { center: true } });
  if (!invoice) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  return new NextResponse(Buffer.from(await invoicePdf(invoice, invoice.center)), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="faktura-${invoice.period}.pdf"` },
  });
}
