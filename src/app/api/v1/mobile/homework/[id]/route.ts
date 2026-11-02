import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";

/** Vazifa tafsiloti: tavsif, ustoz fayli va o‘quvchining javobi (baho va izoh bilan). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const { id } = await params;
  const hw = await prisma.homework.findUnique({ where: { id }, select: { id: true, title: true, description: true, dueDate: true, fileUrl: true, fileName: true, groupId: true, quizData: true } });
  if (!hw || !student.groupStudents.some((g) => g.groupId === hw.groupId)) return NextResponse.json({ error: "Topshiriq topilmadi" }, { status: 404 });
  const sub = await prisma.homeworkSubmission.findUnique({ where: { homeworkId_studentId: { homeworkId: id, studentId: student.id } } });
  return NextResponse.json({
    id: hw.id,
    title: hw.title,
    description: hw.description,
    due_date: hw.dueDate.toISOString(),
    file_url: hw.fileUrl,
    file_name: hw.fileName,
    is_quiz: Array.isArray(hw.quizData) && (hw.quizData as unknown[]).length > 0,
    submission: sub
      ? { content: sub.content, file_url: sub.fileUrl, submitted_at: sub.submittedAt.toISOString(), grade: sub.gradedAt ? sub.grade : null, feedback: sub.feedback, graded_at: sub.gradedAt?.toISOString() ?? null }
      : null,
  });
}
