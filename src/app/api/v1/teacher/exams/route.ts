import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessGroup, groupScope } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

/** Imtihonlar: ustoz — o‘z guruhlari, super admin — hammasi. Natijalar soni va o‘rtacha ball bilan. */
export async function GET() {
  const { session, error } = await authorize(["TEACHER", "OWNER"]);
  if (error) return error;
  const groups = await prisma.group.findMany({ where: { ...groupScope(session), status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const exams = await prisma.exam.findMany({
    where: session.role === "TEACHER" ? { groupId: { in: groups.map((g) => g.id) } } : {},
    include: { results: { select: { score: true } } },
    orderBy: { date: "desc" },
    take: 100,
  });
  const allGroups = session.role === "TEACHER" ? groups : await prisma.group.findMany({ where: { id: { in: exams.map((e) => e.groupId) } }, select: { id: true, name: true } });
  const groupName = new Map([...groups, ...allGroups].map((g) => [g.id, g.name]));
  return NextResponse.json({
    groups,
    exams: exams.map((e) => ({
      id: e.id,
      title: e.title,
      date: e.date,
      groupId: e.groupId,
      group: groupName.get(e.groupId) ?? "—",
      maxScore: e.maxScore,
      passScore: e.passScore,
      results: e.results.length,
      average: e.results.length ? Math.round(e.results.reduce((s, r) => s + r.score, 0) / e.results.length) : null,
      passed: e.results.filter((r) => r.score >= e.passScore).length,
    })),
  });
}

/** { groupId, title, date, maxScore?, passScore? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["TEACHER", "OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const groupId = String(body.groupId ?? "");
  if (!(await canAccessGroup(session, groupId))) return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
  const date = body.date ? new Date(body.date) : new Date();
  const maxScore = Math.round(Number(body.maxScore ?? 100));
  const passScore = Math.round(Number(body.passScore ?? Math.round(maxScore * 0.6)));
  if (title.length < 2) return NextResponse.json({ error: "Imtihon nomini kiriting" }, { status: 400 });
  if (Number.isNaN(date.getTime())) return NextResponse.json({ error: "Sana noto‘g‘ri" }, { status: 400 });
  if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > 1000) return NextResponse.json({ error: "Maksimal ball 1–1000" }, { status: 400 });
  if (!Number.isInteger(passScore) || passScore < 0 || passScore > maxScore) return NextResponse.json({ error: "O‘tish bali 0 va maksimal ball orasida" }, { status: 400 });
  const exam = await prisma.exam.create({ data: { groupId, title, date, maxScore, passScore, createdById: session.userId } });
  await audit(session.userId, "EXAM_CREATE", "Exam", exam.id, { newValue: { groupId, title, maxScore } });
  return NextResponse.json({ id: exam.id }, { status: 201 });
}
