import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";

/** O‘quvchining imtihon natijalari (eng yangisi birinchi) va guruhdagi o‘rtacha ball. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const results = await prisma.examResult.findMany({
    where: { studentId: student.id },
    include: { exam: { include: { results: { select: { score: true } } } } },
    orderBy: { exam: { date: "desc" } },
    take: 50,
  });
  const groupName = new Map(student.groupStudents.map((g) => [g.groupId, g.group.name]));
  return NextResponse.json(
    results.map((r) => ({
      id: r.id,
      title: r.exam.title,
      group: groupName.get(r.exam.groupId) ?? "",
      date: r.exam.date.toISOString(),
      score: r.score,
      max_score: r.exam.maxScore,
      pass_score: r.exam.passScore,
      passed: r.score >= r.exam.passScore,
      group_average: Math.round(r.exam.results.reduce((s, x) => s + x.score, 0) / Math.max(1, r.exam.results.length)),
      comment: r.comment,
    }))
  );
}
