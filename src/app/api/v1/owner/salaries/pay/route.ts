import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { monthSalaries } from "@/lib/finance";
import { notifyUsers } from "@/lib/notify";

/** { teacherId, month } — hisoblangan oylik to‘landi deb belgilanadi (summa o‘sha paytdagi hisobdan). */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const month = typeof body.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(body.month) ? body.month : null;
  if (!month || typeof body.teacherId !== "string") return NextResponse.json({ error: "So‘rov noto‘g‘ri" }, { status: 400 });
  const [line] = await monthSalaries(month, body.teacherId);
  if (!line) return NextResponse.json({ error: "Ustoz topilmadi" }, { status: 404 });
  if (line.paid) return NextResponse.json({ error: "Bu oy uchun allaqachon to‘langan" }, { status: 409 });
  const amount = body.amount !== undefined ? Math.round(Number(body.amount)) : line.amount;
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Summa 0 dan katta bo‘lsin" }, { status: 400 });
  const payout = await prisma.salaryPayout.create({
    data: {
      teacherId: line.teacherId,
      month,
      amount,
      paidById: session.userId,
      details: { rule: line.rule, lessons: line.lessons, students: line.students, revenue: line.revenue, calculated: line.amount },
    },
  });
  await audit(session.userId, "SALARY_PAID", "Teacher", line.teacherId, { newValue: { month, amount } });
  const teacher = await prisma.teacher.findFirst({ where: { id: line.teacherId }, select: { userId: true } });
  if (teacher) {
    void notifyUsers([teacher.userId], {
      type: "PAYMENT",
      title: "Oylik to‘landi 💰",
      body: `${month} oyi uchun ${amount.toLocaleString("ru-RU")} so‘m`,
      data: { screen: "salary" },
    }).catch(() => {});
  }
  return NextResponse.json(payout, { status: 201 });
}
