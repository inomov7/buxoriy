import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { studentDeckWhere } from "@/lib/practice";

/** So'z kartochkalari to'plamlari (o'quvchining kurslari bo'yicha) — har birida kartochkalar va o'zlashtirish. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const now = new Date();
  const decks = await prisma.flashcardDeck.findMany({
    where: await studentDeckWhere(student.id),
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      description: true,
      cards: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          front: true,
          back: true,
          example: true,
          reviews: { where: { studentId: student.id }, select: { box: true, dueAt: true } },
        },
      },
    },
  });
  return NextResponse.json(
    decks.map((d) => ({
      id: d.id,
      title: d.title,
      description: d.description,
      total: d.cards.length,
      learned: d.cards.filter((c) => (c.reviews[0]?.box ?? 0) >= 4).length,
      due: d.cards.filter((c) => !c.reviews[0] || c.reviews[0].dueAt <= now).length,
      cards: d.cards.map((c) => ({
        id: c.id,
        front: c.front,
        back: c.back,
        example: c.example,
        box: c.reviews[0]?.box ?? 0,
      })),
    }))
  );
}
