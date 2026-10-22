import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { nextReview, studentDeckWhere } from "@/lib/practice";

/** Kartochka javobi: { cardId, correct } — keyingi takrorlash vaqtini belgilaydi. */
export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const cardId = typeof body.cardId === "string" ? body.cardId : "";
  const correct = body.correct === true;

  // Faqat o'quvchining o'z kurslaridagi kartochka
  const card = await prisma.flashcard.findFirst({
    where: { id: cardId, deck: await studentDeckWhere(student.id) },
    select: { id: true },
  });
  if (!card) return NextResponse.json({ error: "Kartochka topilmadi" }, { status: 404 });

  const existing = await prisma.flashcardReview.findUnique({
    where: { studentId_cardId: { studentId: student.id, cardId } },
  });
  const next = nextReview(existing?.box ?? 0, correct);
  const review = await prisma.flashcardReview.upsert({
    where: { studentId_cardId: { studentId: student.id, cardId } },
    create: {
      studentId: student.id,
      cardId,
      box: next.box,
      dueAt: next.dueAt,
      correct: correct ? 1 : 0,
      wrong: correct ? 0 : 1,
      lastReviewedAt: new Date(),
    },
    update: {
      box: next.box,
      dueAt: next.dueAt,
      correct: { increment: correct ? 1 : 0 },
      wrong: { increment: correct ? 0 : 1 },
      lastReviewedAt: new Date(),
    },
  });
  return NextResponse.json({ box: review.box, dueAt: review.dueAt.toISOString() });
}
