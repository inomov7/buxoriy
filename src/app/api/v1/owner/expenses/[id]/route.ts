import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const expense = await prisma.expense.findFirst({ where: { id: (await params).id } });
  if (!expense) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  await prisma.expense.delete({ where: { id: expense.id } });
  await audit(session.userId, "EXPENSE_DELETE", "Expense", expense.id, { oldValue: { category: expense.category, amount: expense.amount } });
  return NextResponse.json({ success: true });
}
