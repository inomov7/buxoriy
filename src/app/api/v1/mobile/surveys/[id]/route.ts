import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileAccount } from "@/lib/mobile-auth";
import { pendingSurveys, surveyTargetsFor } from "@/lib/surveys";

type Params = { params: Promise<{ id: string }> };

/** Javob: { nps_score: 0–10, teacher_score?: 1–5, comment? } — bir marta. */
export async function POST(req: NextRequest, { params }: Params) {
  const account = await getMobileAccount(req);
  if (!account) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const { id } = await params;
  const pending = await pendingSurveys(account);
  if (!pending.some((s) => s.id === id)) return NextResponse.json({ error: "So‘rovnoma topilmadi yoki javob berilgan" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const nps = Math.round(Number(body.nps_score));
  if (!Number.isInteger(nps) || nps < 0 || nps > 10) return NextResponse.json({ error: "Bahoni tanlang (0–10)" }, { status: 400 });
  const ts = body.teacher_score === undefined || body.teacher_score === null ? null : Math.round(Number(body.teacher_score));
  if (ts !== null && (!Number.isInteger(ts) || ts < 1 || ts > 5)) return NextResponse.json({ error: "Ustoz bahosi 1–5" }, { status: 400 });
  const survey = await prisma.survey.findUnique({ where: { id }, select: { groupId: true } });
  const { teacherFor } = await surveyTargetsFor(account);
  const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) || null : null;
  await prisma.surveyResponse.create({
    data: { surveyId: id, userId: account.userId, npsScore: nps, teacherScore: ts, teacherId: teacherFor(survey?.groupId ?? null), comment },
  });
  return NextResponse.json({ ok: true });
}
