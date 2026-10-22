import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { dayKey, growthSummary, XP_RULES } from "@/lib/growth";

/** Mashq tugadi: { total, correct } — natija saqlanadi va ball beriladi. */
export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const total = Math.min(100, Math.max(0, Math.round(Number(body.total) || 0)));
  const correct = Math.min(total, Math.max(0, Math.round(Number(body.correct) || 0)));
  if (total === 0) return NextResponse.json({ error: "Mashq bo'sh" }, { status: 400 });

  // Bir kunda ko'pi bilan 5 ta mashq ball beradi — cheksiz ball yig'ib bo'lmasin
  const today = dayKey(new Date());
  const todayCount = await prisma.practiceSession.count({ where: { studentId: student.id, day: today } });
  const session = await prisma.practiceSession.create({
    data: { studentId: student.id, day: today, total, correct: todayCount < 5 ? correct : 0 },
  });
  const summary = await growthSummary(student.id, student.groupStudents[0]?.groupId ?? null);
  return NextResponse.json({
    id: session.id,
    earned: todayCount < 5 ? correct * XP_RULES.practicePerCorrect : 0,
    streak: summary.streak,
    xp: summary.xp,
  });
}
