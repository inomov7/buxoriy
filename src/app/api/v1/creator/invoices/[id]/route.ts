import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { markInvoicePaid } from "@/lib/center-billing";

/** { action: "pay", method? } — to‘landi (muddat uzayadi) yoki { action: "void" } — bekor. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const invoice = await systemPrisma.centerInvoice.findUnique({ where: { id: (await params).id } });
  if (!invoice) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (body.action === "pay") {
    if (invoice.status === "PAID") return NextResponse.json({ error: "Allaqachon to‘langan" }, { status: 409 });
    const method = typeof body.method === "string" && body.method ? body.method.slice(0, 30) : "TRANSFER";
    const paidUntil = await markInvoicePaid(invoice, method);
    await audit(session.userId, "CENTER_INVOICE_PAID", "CenterInvoice", invoice.id, { newValue: { method, paidUntil } });
    return NextResponse.json({ success: true, paidUntil });
  }
  if (body.action === "void") {
    if (invoice.status === "PAID") return NextResponse.json({ error: "To‘langan fakturani bekor qilib bo‘lmaydi" }, { status: 409 });
    await systemPrisma.centerInvoice.update({ where: { id: invoice.id }, data: { status: "VOID" } });
    await audit(session.userId, "CENTER_INVOICE_VOID", "CenterInvoice", invoice.id);
    return NextResponse.json({ success: true });
  }
  return NextResponse.json({ error: "Noma'lum amal" }, { status: 400 });
}
