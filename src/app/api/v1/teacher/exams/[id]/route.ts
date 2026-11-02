import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessGroup } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { parentUsersOf } from "@/lib/parents";

type Params = { params: Promise<{ id: string }> };

async function load(id: string) {
  return prisma.exam.findUnique({ where: { id }, include: { results: true } });
}

/** Imtihon va guruh o‘quvchilari (natija kiritish jadvali uchun). */
export async function GET(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["TEACHER", "OWNER"]);
  if (error) return error;
  const exam = await load((await params).id);
  if (!exam || !(await canAccessGroup(session, exam.groupId))) return NextResponse.json({ error: "Imtihon topilmadi" }, { status: 404 });
  const members = await prisma.groupStudent.findMany({
    where: { groupId: exam.groupId, isActive: true },
    select: { student: { select: { id: true, user: { select: { firstName: true, lastName: true } } } } },
  });
  const byStudent = new Map(exam.results.map((r) => [r.studentId, r]));
  return NextResponse.json({
    exam: { id: exam.id, title: exam.title, date: exam.date, maxScore: exam.maxScore, passScore: exam.passScore },
    students: members
      .map((m) => ({
        id: m.student.id,
        name: `${m.student.user.firstName} ${m.student.user.lastName}`.trim(),
        score: byStudent.get(m.student.id)?.score ?? null,
        comment: byStudent.get(m.student.id)?.comment ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
}

/** Natijalar: { results: [{ studentId, score, comment? }] } — yangi natija bo‘yicha o‘quvchi va ota-onaga xabar. */
export async function PUT(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["TEACHER", "OWNER"]);
  if (error) return error;
  const exam = await load((await params).id);
  if (!exam || !(await canAccessGroup(session, exam.groupId))) return NextResponse.json({ error: "Imtihon topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.results)) return NextResponse.json({ error: "Natijalar ro‘yxati kerak" }, { status: 400 });
  const members = new Set(
    (await prisma.groupStudent.findMany({ where: { groupId: exam.groupId }, select: { studentId: true } })).map((m) => m.studentId)
  );
  const rows: { studentId: string; score: number; comment: string | null }[] = [];
  for (const r of body.results) {
    if (r?.score === null || r?.score === "" || r?.score === undefined) continue;
    const score = Math.round(Number(r.score));
    if (!members.has(String(r.studentId))) return NextResponse.json({ error: "O‘quvchi bu guruhda emas" }, { status: 400 });
    if (!Number.isInteger(score) || score < 0 || score > exam.maxScore) return NextResponse.json({ error: `Ball 0–${exam.maxScore} oralig‘ida` }, { status: 400 });
    rows.push({ studentId: String(r.studentId), score, comment: typeof r.comment === "string" ? r.comment.trim().slice(0, 300) || null : null });
  }
  const before = new Set(exam.results.map((r) => r.studentId));
  await prisma.$transaction(
    rows.map((r) =>
      prisma.examResult.upsert({
        where: { examId_studentId: { examId: exam.id, studentId: r.studentId } },
        update: { score: r.score, comment: r.comment },
        create: { examId: exam.id, studentId: r.studentId, score: r.score, comment: r.comment },
      })
    )
  );
  // Yangi natija chiqqan o‘quvchilarga (va ota-onasiga) bildirishnoma
  const fresh = rows.filter((r) => !before.has(r.studentId));
  if (fresh.length) {
    const users = await prisma.student.findMany({ where: { id: { in: fresh.map((r) => r.studentId) } }, select: { id: true, userId: true } });
    const parents = await parentUsersOf(users.map((u) => u.id));
    for (const u of users) {
      const r = fresh.find((x) => x.studentId === u.id)!;
      await notifyUsers([u.userId, ...(parents.get(u.id) ?? [])], {
        type: "GRADE",
        title: "Imtihon natijasi",
        body: `${exam.title}: ${r.score}/${exam.maxScore}${r.score >= exam.passScore ? " ✓" : ""}`,
        data: { screen: "grades" },
      }).catch(() => 0);
    }
  }
  await audit(session.userId, "EXAM_RESULTS", "Exam", exam.id, { newValue: { count: rows.length } });
  return NextResponse.json({ saved: rows.length });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["TEACHER", "OWNER"]);
  if (error) return error;
  const exam = await load((await params).id);
  if (!exam || !(await canAccessGroup(session, exam.groupId))) return NextResponse.json({ error: "Imtihon topilmadi" }, { status: 404 });
  await prisma.exam.delete({ where: { id: exam.id } });
  await audit(session.userId, "EXAM_DELETE", "Exam", exam.id, { oldValue: { title: exam.title } });
  return NextResponse.json({ ok: true });
}
