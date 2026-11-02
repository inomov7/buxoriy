import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";
import { isOwnImageUrl } from "@/lib/uploads";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json(
        { error: "Avtorizatsiyadan o'tilmagan" },
        { status: 401 }
      );
    }

    const { id: homeworkId } = await params;
    const body = await req.json();
    const { answers: inputAnswers, content } = body;

    const homework = await prisma.homework.findUnique({
      where: { id: homeworkId },
      include: {
        group: true,
      },
    });

    // Faqat o‘z guruhining topshirig‘i
    if (!homework || !student.groupStudents.some((g) => g.groupId === homework.groupId)) {
      return NextResponse.json(
        { error: "Topshiriq topilmadi" },
        { status: 404 }
      );
    }

    const quizQuestions = (homework.quizData as any[]) || [];
    const isQuiz = Array.isArray(quizQuestions) && quizQuestions.length > 0;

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
          correctOption: correctIndex,
          isCorrect,
        };
      });
    }

    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

    // Yozma vazifa: matn va/yoki rasm (ilovadan yuklangan) — bahoni ustoz qo‘yadi
    if (!isQuiz) {
      const text = typeof content === "string" ? content.trim().slice(0, 5000) : "";
      if (body.file_url != null && body.file_url !== "" && !(typeof body.file_url === "string" && isOwnImageUrl(body.file_url))) {
        return NextResponse.json({ error: "Rasm yuklanmadi — qayta biriktirib ko‘ring" }, { status: 400 });
      }
      const fileUrl = typeof body.file_url === "string" && body.file_url ? body.file_url : null;
      if (!text && !fileUrl) {
        return NextResponse.json({ error: "Javob yozing yoki rasm biriktiring" }, { status: 400 });
      }
      const existing = await prisma.homeworkSubmission.findUnique({
        where: { homeworkId_studentId: { homeworkId, studentId: student.id } },
        select: { gradedAt: true },
      });
      if (existing?.gradedAt) {
        return NextResponse.json({ error: "Vazifa baholangan — qayta topshirib bo‘lmaydi" }, { status: 409 });
      }
      const sub = await prisma.homeworkSubmission.upsert({
        where: { homeworkId_studentId: { homeworkId, studentId: student.id } },
        update: { content: text || null, fileUrl, fileName: fileUrl ? fileUrl.split("/").pop() : null, submittedAt: new Date() },
        create: { homeworkId, studentId: student.id, content: text || null, fileUrl, fileName: fileUrl ? fileUrl.split("/").pop() : null },
      });
      return NextResponse.json({ success: true, submissionId: sub.id, message: "Vazifa topshirildi — ustoz tekshiradi" });
    }

    // Upsert student's submission
    const submission = await prisma.homeworkSubmission.upsert({
      where: {
        homeworkId_studentId: {
          homeworkId,
          studentId: student.id,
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
        studentId: student.id,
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
      gradedAnswers,
      message: `Test muvaffaqiyatli topshirildi! Sizning natijangiz: ${score}/${maxScore} (${percentage}%)`,
    });
  } catch (error: any) {
    console.error("Mobile homework submit error:", error);
    return NextResponse.json(
      { error: error?.message || "Testni topshirishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
