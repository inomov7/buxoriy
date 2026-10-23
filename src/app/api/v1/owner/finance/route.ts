import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { monthKey } from "@/lib/growth";
import { branchReport, EXPENSE_CATEGORIES, financeSeries, monthExpenses, monthRevenue, monthSalaries } from "@/lib/finance";

/** Moliya: 6 oylik tushum/xarajat/oylik/sof foyda, tanlangan oy tafsiloti va filiallar kesimi. ?month&branchId */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const month = req.nextUrl.searchParams.get("month") ?? monthKey(new Date());
  const branchId = req.nextUrl.searchParams.get("branchId") || null;
  const [series, revenue, expenses, salaries, branches, branchList] = await Promise.all([
    financeSeries(6, branchId),
    monthRevenue(month, branchId),
    monthExpenses(month, branchId),
    branchId ? Promise.resolve([]) : monthSalaries(month),
    branchReport(month),
    prisma.branch.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const salaryPaid = salaries.reduce((s, l) => s + (l.paid?.amount ?? 0), 0);
  const salaryDue = salaries.reduce((s, l) => s + (l.paid ? 0 : l.amount), 0);
  return NextResponse.json({
    month,
    series,
    summary: {
      revenue,
      expenses: expenses.total,
      salaryPaid,
      salaryDue,
      // Hali to‘lanmagan oyliklar ham hisobga olingan kutilayotgan sof foyda
      net: revenue - expenses.total - salaryPaid - salaryDue,
    },
    byCategory: Object.entries(EXPENSE_CATEGORIES).map(([key, label]) => ({ key, label, amount: expenses.byCategory[key] ?? 0 })),
    branches,
    branchList,
    categories: EXPENSE_CATEGORIES,
  });
}
