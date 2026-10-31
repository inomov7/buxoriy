import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { npsOf } from "@/lib/surveys";

/** So‘rovnomalar va natijalar: NPS, ustozlar reytingi, izohlar. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const [surveys, teachers] = await Promise.all([
    prisma.survey.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { responses: { select: { npsScore: true, teacherScore: true, teacherId: true, comment: true, createdAt: true }, orderBy: { createdAt: "desc" } } },
    }),
    prisma.teacher.findMany({ select: { id: true, user: { select: { firstName: true, lastName: true } } } }),
  ]);
  const teacherName = new Map(teachers.map((t) => [t.id, `${t.user.firstName} ${t.user.lastName}`.trim()]));
  const groups = await prisma.group.findMany({ where: { id: { in: surveys.map((s) => s.groupId).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  const groupName = new Map(groups.map((g) => [g.id, g.name]));

  // Barcha so‘rovnomalar bo‘yicha ustozlar reytingi
  const byTeacher = new Map<string, number[]>();
  for (const s of surveys) for (const r of s.responses) if (r.teacherId && r.teacherScore) byTeacher.set(r.teacherId, [...(byTeacher.get(r.teacherId) ?? []), r.teacherScore]);

  return NextResponse.json({
    surveys: surveys.map((s) => ({
      id: s.id,
      title: s.title,
      audience: s.audience,
      group: s.groupId ? groupName.get(s.groupId) ?? null : null,
      parents: s.parents,
      isActive: s.isActive,
      createdAt: s.createdAt,
      responses: s.responses.length,
      nps: npsOf(s.responses.map((r) => r.npsScore)),
      comments: s.responses
        .filter((r) => r.comment)
        .slice(0, 10)
        .map((r) => ({ text: r.comment, score: r.npsScore, teacher: r.teacherId ? teacherName.get(r.teacherId) ?? null : null, at: r.createdAt })),
    })),
    teachers: [...byTeacher.entries()]
      .map(([id, scores]) => ({ id, name: teacherName.get(id) ?? "—", avg: Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10, count: scores.length }))
      .sort((a, b) => b.avg - a.avg),
  });
}

/** Yangi so‘rovnoma: { title, audience: ALL | GROUP, groupId?, parents? } — ilovaga bildirishnoma boradi. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
  if (title.length < 3) return NextResponse.json({ error: "Sarlavha yozing" }, { status: 400 });
  const audience = body.audience === "GROUP" ? "GROUP" : "ALL";
  let groupId: string | null = null;
  if (audience === "GROUP") {
    const g = await prisma.group.findFirst({ where: { id: String(body.groupId ?? ""), status: "ACTIVE" }, select: { id: true } });
    if (!g) return NextResponse.json({ error: "Guruhni tanlang" }, { status: 400 });
    groupId = g.id;
  }
  const parents = body.parents === true;
  const survey = await prisma.survey.create({ data: { title, audience, groupId, parents, createdById: session.userId } });

  // Bildirishnoma: guruh(lar) o‘quvchilari va kerak bo‘lsa ota-onalari
  const members = await prisma.groupStudent.findMany({
    where: { isActive: true, group: { status: "ACTIVE", ...(groupId ? { id: groupId } : {}) }, student: { user: { isActive: true } } },
    select: { student: { select: { userId: true, parentLinks: { select: { parentUserId: true } } } } },
  });
  const users = new Set<string>();
  for (const m of members) {
    users.add(m.student.userId);
    if (parents) for (const p of m.student.parentLinks) users.add(p.parentUserId);
  }
  void notifyUsers([...users], { type: "ADMIN_MESSAGE", title: "Fikringiz muhim", body: `${title} — 1 daqiqalik so‘rovnoma`, data: { screen: "survey", surveyId: survey.id } }).catch(() => 0);
  await audit(session.userId, "SURVEY_CREATE", "Survey", survey.id, { newValue: { title, audience, groupId, parents, recipients: users.size } });
  return NextResponse.json({ id: survey.id, recipients: users.size }, { status: 201 });
}
