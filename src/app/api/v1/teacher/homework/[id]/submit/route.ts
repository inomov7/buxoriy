import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: homeworkId } = await params;
    const body = await req.json();
    const { studentId: inputStudentId, answers: inputAnswers, content } = body;

    const homework = await prisma.homework.findUnique({
      where: { id: homeworkId },
      include: {
        group: {
          include: {
            students: { where: { isActive: true } },
          },
        },
      },
    });

    if (!homework) {
      return NextResponse.json({ error: "Topshiriq topilmadi" }, { status: 404 });
    }

    // Determine target student
    let studentId = inputStudentId;
    if (studentId) {
      const s = await prisma.student.findFirst({
        where: {
          OR: [{ id: studentId }, { userId: studentId }],
        },
      });
      if (s) studentId = s.id;
    } else {
      const session = await getSession();
      if (session?.userId) {
        const student = await prisma.student.findUnique({
          where: { userId: session.userId },
        });
        if (student) studentId = student.id;
      }
    }

    if (!studentId) {
      // Fallback: take first student in the group
      studentId = homework.group.students[0]?.studentId;
    }

    if (!studentId) {
      return NextResponse.json(
        { error: "O'quvchi aniqlanmadi yoki guruhda o'quvchilar yo'q" },
        { status: 400 }
      );
    }

    const quizQuestions = (homework.quizData as any[]) || [];
    const isQuiz = Boolean(quizQuestions && quizQuestions.length > 0);

    let score = 0;
    const maxScore = isQuiz ? quizQuestions.length : 100;
    let gradedAnswers: any[] = [];

    if (isQuiz && Array.isArray(inputAnswers)) {
      gradedAnswers = inputAnswers.map((ans: any) => {
        const q = quizQuestions.find((item: any) => item.id === ans.questionId);
        const correctIndex = q ? q.correctIndex : -1;
        const isCorrect = ans.selectedOption === correctIndex;
        if (isCorrect) score += 1;

        return {
          questionId: ans.questionId,
          selectedOption: ans.selectedOption,
          isCorrect,
        };
      });
    }

    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

    // Upsert submission
    const submission = await prisma.homeworkSubmission.upsert({
      where: {
        homeworkId_studentId: {
          homeworkId,
          studentId,
        },
      },
      update: {
        answers: isQuiz ? gradedAnswers : undefined,
        score: isQuiz ? score : undefined,
        maxScore: isQuiz ? maxScore : undefined,
        grade: percentage,
        content: content || (isQuiz ? `Quiz yechildi: ${score}/${maxScore}` : undefined),
        submittedAt: new Date(),
      },
      create: {
        homeworkId,
        studentId,
        answers: isQuiz ? gradedAnswers : undefined,
        score: isQuiz ? score : undefined,
        maxScore: isQuiz ? maxScore : undefined,
        grade: percentage,
        content: content || (isQuiz ? `Quiz yechildi: ${score}/${maxScore}` : undefined),
        submittedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      submissionId: submission.id,
      score,
      maxScore,
      percentage,
      message: "Topshiriq muvaffaqiyatli saqlandi",
    });
  } catch (error: any) {
    console.error("Homework submit error:", error);
    return NextResponse.json({ error: error?.message || "Topshiriqni topshirishda xatolik" }, { status: 500 });
  }
}
