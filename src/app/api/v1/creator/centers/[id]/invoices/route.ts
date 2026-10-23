import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/** Qo‘lda hisob-faktura: { period: "YYYY-MM", amount? } (summa berilmasa — markazning oylik narxi). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const center = await systemPrisma.center.findUnique({ where: { id: (await params).id } });
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const period = typeof body.period === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(body.period) ? body.period : null;
  if (!period) return NextResponse.json({ error: "Davr YYYY-MM ko‘rinishida bo‘lsin" }, { status: 400 });
  const amount = body.amount === undefined || body.amount === "" ? center.monthlyPrice : Math.round(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Summa noto‘g‘ri" }, { status: 400 });
  const [y, m] = period.split("-").map(Number);
  try {
    const invoice = await systemPrisma.centerInvoice.create({
      data: { centerId: center.id, period, amount, dueDate: new Date(y, m - 1, 10) },
    });
    return NextResponse.json(invoice, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Bu oy uchun faktura allaqachon bor" }, { status: 409 });
  }
}
