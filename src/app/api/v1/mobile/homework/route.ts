import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json(
        { error: "Avtorizatsiyadan o'tilmagan" },
        { status: 401 }
      );
    }

    const groupIds = student.groupStudents.map((gs) => gs.groupId);
    if (groupIds.length === 0) {
      return NextResponse.json({ homeworks: [], pending_count: 0 });
    }

    const homeworks = await prisma.homework.findMany({
      where: {
        groupId: { in: groupIds },
      },
      orderBy: { createdAt: "desc" },
      include: {
        group: {
          include: {
            course: true,
          },
        },
        submissions: {
          where: { studentId: student.id },
        },
      },
    });

    const formatted = homeworks.map((h) => {
      const quizQuestions = (h.quizData as any[]) || [];
      const isQuiz = Array.isArray(quizQuestions) && quizQuestions.length > 0;
      const sub = h.submissions[0] || null;
      const hasSubmitted = Boolean(sub);

      // Only expose correctIndex if student already submitted, so they can review answers
      const questions = isQuiz
        ? quizQuestions.map((q: any) => ({
            id: q.id,
            question: q.question,
            options: q.options || [],
            correctIndex: hasSubmitted ? q.correctIndex : undefined,
          }))
        : [];

      return {
        id: h.id,
        title: h.title,
        description: h.description,
        due_date: h.dueDate ? h.dueDate.toISOString() : null,
        created_at: h.createdAt.toISOString(),
        group_id: h.groupId,
        group_name: h.group.name,
        course_name: h.group.course.name,
        is_quiz: isQuiz,
        total_questions: quizQuestions.length,
        questions,
        has_submitted: hasSubmitted,
        submission: sub
          ? {
              id: sub.id,
              score: sub.score,
              max_score: sub.maxScore,
              grade: sub.grade,
              content: sub.content,
              submitted_at: sub.submittedAt.toISOString(),
              answers: sub.answers,
            }
          : null,
      };
    });

    return NextResponse.json({
      homeworks: formatted,
      pending_count: formatted.filter((h) => h.is_quiz && !h.has_submitted).length,
    });
  } catch (error: any) {
    console.error("Mobile homeworks error:", error);
    return NextResponse.json(
      { error: "Topshiriqlarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
