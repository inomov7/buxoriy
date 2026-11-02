import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { teacherScores } from "@/lib/analytics";

/**
 * Ustozning o‘z ko‘rsatkichlari (90 kun) va o‘quvchilar bahosi: o‘rtacha, taqsimot va anonim izohlar
 * (ism, guruh va aniq sana ko‘rsatilmaydi; 3 tadan kam javobda izohlar yashiriladi — kim yozgani bilinmasligi uchun).
 */
export async function GET() {
  const { session, error } = await authorize(["TEACHER"]);
  if (error) return error;
  const teacher = await prisma.teacher.findUnique({ where: { userId: session.userId }, select: { id: true } });
  if (!teacher) return NextResponse.json({ error: "Ustoz topilmadi" }, { status: 404 });
  const [[score], responses] = await Promise.all([
    teacherScores(90, teacher.id),
    prisma.surveyResponse.findMany({
      where: { teacherId: teacher.id, teacherScore: { not: null } },
      select: { teacherScore: true, comment: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
  ]);
  const scores = responses.map((r) => r.teacherScore!);
  const distribution = [5, 4, 3, 2, 1].map((v) => ({ value: v, count: scores.filter((s) => s === v).length }));
  const comments =
    responses.length >= 3
      ? responses
          .filter((r) => r.comment)
          .slice(0, 20)
          .map((r) => ({ score: r.teacherScore, text: r.comment, month: `${r.createdAt.getFullYear()}-${String(r.createdAt.getMonth() + 1).padStart(2, "0")}` }))
      : [];
  return NextResponse.json({
    performance: score ?? null,
    ratings: {
      average: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
      count: scores.length,
      distribution,
      comments,
      hiddenComments: responses.length < 3 && responses.some((r) => r.comment),
    },
  });
}
