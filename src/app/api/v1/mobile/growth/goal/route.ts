import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { monthKey } from "@/lib/growth";

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Joriy oy uchun shaxsiy maqsad. */
export async function PUT(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const month = monthKey(new Date());
  const data = {
    lessons: clamp(body.lessons, 1, 60, 12),
    attendance: clamp(body.attendance, 10, 100, 90),
    xp: clamp(body.xp, 50, 10000, 500),
  };
  const goal = await prisma.studentGoal.upsert({
    where: { studentId_month: { studentId: student.id, month } },
    create: { studentId: student.id, month, ...data },
    update: data,
  });
  return NextResponse.json(goal);
}
