import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

const TYPES = ["FIXED", "PER_LESSON", "PER_STUDENT", "PERCENT"] as const;

/** { teacherId, type, amount } — PERCENT uchun amount = foiz (1–100). */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const type = TYPES.find((t) => t === body.type);
  const amount = Math.round(Number(body.amount));
  if (!type || !Number.isFinite(amount) || amount < 0) return NextResponse.json({ error: "Qiymat noto‘g‘ri" }, { status: 400 });
  if (type === "PERCENT" && amount > 100) return NextResponse.json({ error: "Foiz 0–100 oralig‘ida" }, { status: 400 });
  const teacher = await prisma.teacher.findFirst({ where: { id: String(body.teacherId) }, select: { id: true } });
  if (!teacher) return NextResponse.json({ error: "Ustoz topilmadi" }, { status: 404 });
  const rule = await prisma.salaryRule.upsert({
    where: { teacherId: teacher.id },
    create: { teacherId: teacher.id, type, amount },
    update: { type, amount },
  });
  await audit(session.userId, "SALARY_RULE", "Teacher", teacher.id, { newValue: { type, amount } });
  return NextResponse.json(rule);
}
