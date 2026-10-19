import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessGroup, forbidden } from "@/lib/api-auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;
    const { id: homeworkId } = await params;

    const homework = await prisma.homework.findUnique({
      where: { id: homeworkId },
      include: {
        group: {
          include: {
            students: {
              where: { isActive: true },
              include: {
                student: {
                  include: {
                    user: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        avatar: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        submissions: {
          include: {
            student: {
              include: {
                user: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    avatar: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!homework) {
      return NextResponse.json({ error: "Topshiriq topilmadi" }, { status: 404 });
    }
    if (!(await canAccessGroup(session, homework.groupId))) return forbidden();

    const quizQuestions = (homework.quizData as any[]) || [];
    const isQuiz = Boolean(quizQuestions && quizQuestions.length > 0);
    const totalQuestions = quizQuestions.length;

    // Create a map of submissions by studentId
    const subMap = new Map<string, any>();
    homework.submissions.forEach((sub) => {
      subMap.set(sub.studentId, sub);
    });

    // Process all active group students
    const studentResults = homework.group.students.map((gs) => {
      const student = gs.student;
      const sub = subMap.get(student.id);

      const studentName = `${student.user.firstName} ${student.user.lastName}`.trim();

      if (!sub) {
        return {
          studentId: student.id,
          name: studentName,
          avatar: student.user.avatar,
          status: "PENDING",
          submittedAt: null,
          score: 0,
          maxScore: isQuiz ? totalQuestions : 100,
          percent: 0,
          content: null,
          answers: [],
          feedback: null,
        };
      }

      const score = sub.score !== null && sub.score !== undefined ? sub.score : (sub.grade || 0);
      const maxScore = sub.maxScore || (isQuiz ? totalQuestions : 100);
      const percent = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

      // Format answers details if it's a quiz
      let detailedAnswers: any[] = [];
      if (isQuiz && Array.isArray(sub.answers)) {
        detailedAnswers = quizQuestions.map((q: any, idx: number) => {
          const studentAns = sub.answers.find((a: any) => a.questionId === q.id || a.questionIndex === idx);
          const selectedOption = studentAns?.selectedOption !== undefined ? studentAns.selectedOption : null;
          const isCorrect = studentAns?.isCorrect ?? (selectedOption === q.correctIndex);

          return {
            questionId: q.id || `q_${idx}`,
            question: q.question,
            options: q.options || [],
            correctIndex: q.correctIndex,
            selectedOption,
            isCorrect,
          };
        });
      }

      return {
        studentId: student.id,
        name: studentName,
        avatar: student.user.avatar,
        status: "SUBMITTED",
        submittedAt: sub.submittedAt
          ? new Date(sub.submittedAt).toLocaleDateString("uz-UZ", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : null,
        score,
        maxScore,
        percent,
        content: sub.content,
        answers: detailedAnswers,
        feedback: sub.feedback,
      };
    });

    const totalStudents = homework.group.students.length;
    const submittedCount = studentResults.filter((s) => s.status === "SUBMITTED").length;
    const pendingCount = totalStudents - submittedCount;
    const submissionRate = totalStudents > 0 ? Math.round((submittedCount / totalStudents) * 100) : 0;

    const submittedStudents = studentResults.filter((s) => s.status === "SUBMITTED");
    const avgScorePercent =
      submittedStudents.length > 0
        ? Math.round(
            submittedStudents.reduce((sum, s) => sum + s.percent, 0) / submittedStudents.length
          )
        : 0;

    return NextResponse.json({
      homework: {
        id: homework.id,
        title: homework.title,
        groupName: homework.group.name,
        groupId: homework.groupId,
        description: homework.description,
        deadline: homework.dueDate.toLocaleDateString("uz-UZ", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        isQuiz,
        totalQuestions,
        quizQuestions,
      },
      stats: {
        totalStudents,
        submittedCount,
        pendingCount,
        submissionRate: `${submissionRate}%`,
        averageScore: `${avgScorePercent}%`,
      },
      students: studentResults,
    });
  } catch (error: any) {
    console.error("Homework submissions error:", error);
    return NextResponse.json(
      { error: "Topshiriq natijalarini yuklashda xatolik" },
      { status: 500 }
    );
  }
}
