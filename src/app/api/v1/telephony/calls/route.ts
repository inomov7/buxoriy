import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

const PERIOD_DAYS: Record<string, number> = { today: 0, week: 7, month: 30 };

/**
 * Qo‘ng‘iroqlar jurnali va statistika.
 * ?type=all|inbound|outbound|missed  &period=today|week|month  &q=raqam  &mine=1  &page=1
 */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type") ?? "all";
  const period = sp.get("period") ?? "today";
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const q = (sp.get("q") ?? "").replace(/\D/g, "");

  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (PERIOD_DAYS[period] ?? 0));

  const base: Prisma.PhoneCallWhereInput = {
    startedAt: { gte: since },
    ...(sp.get("mine") === "1" ? { userId: session.userId } : {}),
    ...(q.length >= 3 ? { clientPhone: { contains: q } } : {}),
  };
  const where: Prisma.PhoneCallWhereInput = {
    ...base,
    ...(type === "inbound" ? { direction: "INBOUND" } : {}),
    ...(type === "outbound" ? { direction: "OUTBOUND" } : {}),
    ...(type === "missed" ? { status: "MISSED", direction: "INBOUND" } : {}),
  };

  const PAGE = 50;
  const [rows, total, all] = await Promise.all([
    prisma.phoneCall.findMany({
      where,
      orderBy: { startedAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE,
      include: {
        lead: { select: { id: true, name: true } },
        user: { select: { firstName: true, lastName: true } },
      },
    }),
    prisma.phoneCall.count({ where }),
    prisma.phoneCall.findMany({
      where: base,
      select: { direction: true, status: true, talkTime: true, userId: true, user: { select: { firstName: true, lastName: true } } },
    }),
  ]);

  const studentIds = rows.map((r) => r.studentId).filter((x): x is string => !!x);
  const students = studentIds.length
    ? await prisma.student.findMany({ where: { id: { in: studentIds } }, select: { id: true, user: { select: { firstName: true, lastName: true } } } })
    : [];
  const studentName = new Map(students.map((s) => [s.id, `${s.user.firstName} ${s.user.lastName}`.trim()]));
  // Sifat bahosi (super admin baholagan qo‘ng‘iroqlar)
  const reviews = rows.length ? await prisma.callReview.findMany({ where: { callId: { in: rows.map((r) => r.id) } }, select: { callId: true, score: true } }) : [];
  const reviewScore = new Map(reviews.map((r) => [r.callId, r.score]));

  const inbound = all.filter((c) => c.direction === "INBOUND");
  const missed = inbound.filter((c) => c.status === "MISSED").length;
  const talked = all.filter((c) => c.status === "COMPLETED");
  const operators = new Map<string, { name: string; calls: number; answered: number; talk: number }>();
  for (const c of all) {
    if (!c.userId || !c.user) continue;
    const o = operators.get(c.userId) ?? { name: `${c.user.firstName} ${c.user.lastName}`.trim(), calls: 0, answered: 0, talk: 0 };
    o.calls++;
    if (c.status === "COMPLETED") {
      o.answered++;
      o.talk += c.talkTime ?? 0;
    }
    operators.set(c.userId, o);
  }

  return NextResponse.json({
    stats: {
      total: all.length,
      inbound: inbound.length,
      outbound: all.length - inbound.length,
      missed,
      answerRate: inbound.length ? Math.round(((inbound.length - missed) / inbound.length) * 100) : null,
      avgTalk: talked.length ? Math.round(talked.reduce((s, c) => s + (c.talkTime ?? 0), 0) / talked.length) : 0,
      operators: [...operators.values()].sort((a, b) => b.calls - a.calls),
    },
    total,
    pages: Math.max(1, Math.ceil(total / PAGE)),
    calls: rows.map((r) => ({
      id: r.id,
      direction: r.direction,
      status: r.status,
      phone: r.clientPhone,
      extension: r.extension,
      operator: r.user ? `${r.user.firstName} ${r.user.lastName}`.trim() : null,
      lead: r.lead,
      student: r.studentId ? { id: r.studentId, name: studentName.get(r.studentId) ?? "" } : null,
      startedAt: r.startedAt,
      duration: r.duration,
      talkTime: r.talkTime,
      hasRecording: r.status === "COMPLETED" && (r.talkTime ?? 0) > 0,
      qaScore: reviewScore.get(r.id) ?? null,
    })),
  });
}
