import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, getSessionTeacher } from "@/lib/api-auth";
import { monthKey } from "@/lib/growth";
import { monthSalaries } from "@/lib/finance";

/** Ustozning o‘z oyligi: joriy oy hisobi va to‘lovlar tarixi. */
export async function GET() {
  const { session, error } = await authorize(["TEACHER"]);
  if (error) return error;
  const teacher = await getSessionTeacher(session);
  if (!teacher) return NextResponse.json({ error: "Ustoz topilmadi" }, { status: 404 });
  const [current] = await monthSalaries(monthKey(new Date()), teacher.id);
  const payouts = await prisma.salaryPayout.findMany({
    where: { teacherId: teacher.id },
    orderBy: { month: "desc" },
    take: 12,
    select: { month: true, amount: true, paidAt: true },
  });
  return NextResponse.json({ current: current ?? null, payouts });
}
