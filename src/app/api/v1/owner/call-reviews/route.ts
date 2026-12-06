import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { parseCriteria, qaScore } from "@/lib/call-qa";

/** ?callId= — mezonlar va shu qo‘ng‘iroq bahosi. */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const callId = req.nextUrl.searchParams.get("callId") ?? "";
  const [settings, call] = await Promise.all([
    prisma.centerSettings.findFirst({ select: { callQaCriteria: true } }),
    callId ? prisma.phoneCall.findUnique({ where: { id: callId }, select: { id: true } }) : null,
  ]);
  if (callId && !call) return NextResponse.json({ error: "Qo‘ng‘iroq topilmadi" }, { status: 404 });
  const review = callId ? await prisma.callReview.findUnique({ where: { callId } }) : null;
  return NextResponse.json({
    criteria: parseCriteria(settings?.callQaCriteria),
    review: review ? { scores: review.scores, score: review.score, comment: review.comment, updatedAt: review.updatedAt } : null,
  });
}

/** Baholash: { callId, scores: { kalit: 0|1|2 }, comment? } — qayta yuborilsa yangilanadi. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = (await req.json().catch(() => null)) as { callId?: unknown; scores?: unknown; comment?: unknown } | null;
  const callId = typeof body?.callId === "string" ? body.callId : "";
  // prisma markaz bo‘yicha cheklangan — boshqa markaz qo‘ng‘irog‘i topilmaydi
  const call = callId ? await prisma.phoneCall.findUnique({ where: { id: callId }, select: { id: true, userId: true, status: true } }) : null;
  if (!call) return NextResponse.json({ error: "Qo‘ng‘iroq topilmadi" }, { status: 404 });
  if (!body?.scores || typeof body.scores !== "object") return NextResponse.json({ error: "Baholar kerak" }, { status: 400 });
  const settings = await prisma.centerSettings.findFirst({ select: { callQaCriteria: true } });
  const criteria = parseCriteria(settings?.callQaCriteria);
  const raw = body.scores as Record<string, unknown>;
  const scores = Object.fromEntries(criteria.map((c) => [c.key, Math.min(2, Math.max(0, Math.round(Number(raw[c.key]) || 0)))]));
  const score = qaScore(criteria, scores);
  const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 1000) || null : null;
  const data = { scores: scores as Prisma.InputJsonValue, score, comment, reviewerId: session.userId, operatorUserId: call.userId };
  await prisma.callReview.upsert({ where: { callId }, create: { callId, ...data }, update: data });
  await audit(session.userId, "CALL_REVIEW", "PhoneCall", callId, { newValue: { score } });
  return NextResponse.json({ ok: true, score });
}
