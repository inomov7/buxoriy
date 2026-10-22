import { prisma } from "@/lib/db";

/** Leitner qutilari bo'yicha keyingi takrorlash oralig'i (kun). */
const INTERVAL_DAYS = [0, 1, 2, 4, 8, 16];

export function nextReview(box: number, correct: boolean, now = new Date()) {
  const nextBox = correct ? Math.min(5, box + 1) : 1;
  const due = new Date(now);
  if (correct) due.setDate(due.getDate() + INTERVAL_DAYS[nextBox]);
  else due.setMinutes(due.getMinutes() + 10);
  return { box: nextBox, dueAt: due };
}

/** O'quvchiga ko'rinadigan kartochka to'plamlari: o'z kurslari va guruhlari bo'yicha. */
export async function studentDeckWhere(studentId: string) {
  const memberships = await prisma.groupStudent.findMany({
    where: { studentId, isActive: true },
    select: { groupId: true, group: { select: { courseId: true } } },
  });
  const groupIds = memberships.map((m) => m.groupId);
  const courseIds = [...new Set(memberships.map((m) => m.group.courseId))];
  return {
    courseId: { in: courseIds },
    OR: [{ groupId: null }, { groupId: { in: groupIds } }],
  };
}

interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
}

export interface Mistake {
  id: string;
  homeworkId: string;
  homeworkTitle: string;
  question: string;
  options: string[];
  correctIndex: number;
  selectedIndex: number;
  date: string;
}

/** Testlarda xato qilingan savollar (eng yangilari birinchi). */
export async function studentMistakes(studentId: string, limit = 50): Promise<Mistake[]> {
  const subs = await prisma.homeworkSubmission.findMany({
    where: { studentId, answers: { not: undefined } },
    orderBy: { submittedAt: "desc" },
    take: 40,
    select: {
      submittedAt: true,
      answers: true,
      homework: { select: { id: true, title: true, quizData: true } },
    },
  });
  const out: Mistake[] = [];
  for (const s of subs) {
    const questions = (Array.isArray(s.homework.quizData) ? s.homework.quizData : []) as unknown as QuizQuestion[];
    const answers = (Array.isArray(s.answers) ? s.answers : []) as unknown as {
      questionId: string;
      selectedOption: number;
      isCorrect: boolean;
    }[];
    for (const a of answers) {
      if (a.isCorrect) continue;
      const q = questions.find((x) => x.id === a.questionId);
      if (!q || !Array.isArray(q.options)) continue;
      out.push({
        id: `${s.homework.id}:${q.id}`,
        homeworkId: s.homework.id,
        homeworkTitle: s.homework.title,
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        selectedIndex: a.selectedOption,
        date: s.submittedAt.toISOString(),
      });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** Kunlik mashq: muddati kelgan kartochkalar (yangilari ham) + xatolar ustida ishlash. */
export async function dailyPractice(studentId: string) {
  const now = new Date();
  const where = await studentDeckWhere(studentId);
  const cards = await prisma.flashcard.findMany({
    where: { deck: where },
    orderBy: [{ deckId: "asc" }, { position: "asc" }],
    select: {
      id: true,
      front: true,
      back: true,
      example: true,
      deck: { select: { title: true } },
      reviews: { where: { studentId }, select: { box: true, dueAt: true } },
    },
    take: 500,
  });
  const due = cards
    .filter((c) => !c.reviews[0] || c.reviews[0].dueAt <= now)
    // avval takrorlanadiganlar, keyin yangilar
    .sort((a, b) => Number(!a.reviews[0]) - Number(!b.reviews[0]))
    .slice(0, 15)
    .map((c) => ({
      id: c.id,
      front: c.front,
      back: c.back,
      example: c.example,
      deck: c.deck.title,
      box: c.reviews[0]?.box ?? 0,
    }));
  const mistakes = (await studentMistakes(studentId, 5)).map((m) => ({
    id: m.id,
    question: m.question,
    options: m.options,
    correctIndex: m.correctIndex,
    source: m.homeworkTitle,
  }));
  return { cards: due, mistakes };
}
