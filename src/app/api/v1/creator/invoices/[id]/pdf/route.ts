import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { invoicePdf } from "@/lib/center-billing";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const invoice = await systemPrisma.centerInvoice.findUnique({ where: { id: (await params).id }, include: { center: true } });
  if (!invoice) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  const bytes = await invoicePdf(invoice, invoice.center);
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="faktura-${invoice.period}.pdf"` },
  });
}
