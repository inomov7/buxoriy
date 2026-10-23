import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { monthKey, monthRange } from "@/lib/growth";
import { isExpenseCategory } from "@/lib/finance";

/** Xarajatlar: ?month=YYYY-MM&branchId= */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const month = req.nextUrl.searchParams.get("month") ?? monthKey(new Date());
  const branchId = req.nextUrl.searchParams.get("branchId");
  const { from, to } = monthRange(month);
  const items = await prisma.expense.findMany({
    where: { date: { gte: from, lt: to }, ...(branchId ? { branchId } : {}) },
    orderBy: { date: "desc" },
    include: { branch: { select: { name: true } } },
  });
  return NextResponse.json(items);
}

/** { category, amount, date, note?, branchId? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  if (!isExpenseCategory(body.category)) return NextResponse.json({ error: "Turini tanlang" }, { status: 400 });
  const amount = Math.round(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Summa noto‘g‘ri" }, { status: 400 });
  const date = typeof body.date === "string" && body.date ? new Date(body.date) : new Date();
  if (Number.isNaN(date.getTime())) return NextResponse.json({ error: "Sana noto‘g‘ri" }, { status: 400 });
  const branch =
    typeof body.branchId === "string" && body.branchId ? await prisma.branch.findFirst({ where: { id: body.branchId }, select: { id: true } }) : null;
  const expense = await prisma.expense.create({
    data: {
      category: body.category,
      amount,
      date,
      note: typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null,
      branchId: branch?.id ?? null,
      createdById: session.userId,
    },
  });
  await audit(session.userId, "EXPENSE_CREATE", "Expense", expense.id, { newValue: { category: body.category, amount } });
  return NextResponse.json(expense, { status: 201 });
}
