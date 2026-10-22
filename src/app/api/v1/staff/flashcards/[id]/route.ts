import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import type { JWTPayload } from "@/lib/auth";
import { parseCards } from "@/lib/flashcards";

type Params = { params: Promise<{ id: string }> };

async function load(session: JWTPayload, id: string) {
  const deck = await prisma.flashcardDeck.findUnique({
    where: { id },
    include: { cards: { orderBy: { position: "asc" } } },
  });
  if (!deck) return null;
  if (session.role === "TEACHER") {
    const ok = await prisma.group.findFirst({
      where: { courseId: deck.courseId, teacher: { userId: session.userId } },
      select: { id: true },
    });
    if (!ok) return "forbidden" as const;
  }
  return deck;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const deck = await load(session, (await params).id);
  if (deck === "forbidden") return forbidden();
  if (!deck) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  const stats = await prisma.flashcardReview.groupBy({
    by: ["cardId"],
    where: { card: { deckId: deck.id } },
    _sum: { correct: true, wrong: true },
    _count: true,
  });
  return NextResponse.json({
    ...deck,
    text: deck.cards.map((c) => [c.front, c.back, c.example].filter(Boolean).join(" - ")).join("\n"),
    stats: Object.fromEntries(stats.map((s) => [s.cardId, { students: s._count, correct: s._sum.correct ?? 0, wrong: s._sum.wrong ?? 0 }])),
  });
}

/** { title?, description?, text? } — text berilsa kartochkalar yangilanadi (bir xil so'zlarning o'zlashtirishi saqlanadi). */
export async function PUT(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const deck = await load(session, (await params).id);
  if (deck === "forbidden") return forbidden();
  if (!deck) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const title = typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 120) : deck.title;
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 300) || null : deck.description;
  await prisma.flashcardDeck.update({ where: { id: deck.id }, data: { title, description } });

  if (typeof body.text === "string") {
    const cards = parseCards(body.text);
    if (cards.length === 0) return NextResponse.json({ error: "Kamida bitta kartochka qolishi kerak" }, { status: 400 });
    const byFront = new Map(deck.cards.map((c) => [c.front.toLowerCase(), c]));
    const keep = new Set<string>();
    for (const c of cards) {
      const existing = byFront.get(c.front.toLowerCase());
      if (existing && !keep.has(existing.id)) {
        keep.add(existing.id);
        await prisma.flashcard.update({ where: { id: existing.id }, data: { back: c.back, example: c.example, position: c.position } });
      } else {
        const created = await prisma.flashcard.create({ data: { ...c, deckId: deck.id } });
        keep.add(created.id);
      }
    }
    // Ro'yxatdan olib tashlangan so'zlar (va ularning takrorlash tarixi) o'chiriladi
    await prisma.flashcard.deleteMany({ where: { deckId: deck.id, id: { notIn: [...keep] } } });
  }
  return NextResponse.json({ success: true });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const deck = await load(session, (await params).id);
  if (deck === "forbidden") return forbidden();
  if (!deck) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  await prisma.flashcardDeck.delete({ where: { id: deck.id } });
  return NextResponse.json({ success: true });
}
