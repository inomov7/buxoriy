import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessGroup, forbidden, groupScope } from "@/lib/api-auth";
import { parseCards } from "@/lib/flashcards";

/** So'z kartochkalari to'plamlari (ustoz — o'z guruhlari kurslari bo'yicha). */
export async function GET() {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const groups = await prisma.group.findMany({
    where: groupScope(session),
    select: { id: true, name: true, courseId: true, course: { select: { name: true } } },
  });
  const courseIds = [...new Set(groups.map((g) => g.courseId))];
  const decks = await prisma.flashcardDeck.findMany({
    where: session.role === "OWNER" ? {} : { courseId: { in: courseIds } },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { cards: true } } },
  });
  const courses = await prisma.course.findMany({
    where: session.role === "OWNER" ? {} : { id: { in: courseIds } },
    select: { id: true, name: true },
  });
  const learnedByDeck = await prisma.flashcardReview.groupBy({
    by: ["cardId"],
    where: { card: { deckId: { in: decks.map((d) => d.id) } } },
    _count: true,
  });
  return NextResponse.json({
    courses,
    groups: groups.map((g) => ({ id: g.id, name: g.name, courseId: g.courseId })),
    decks: decks.map((d) => ({
      id: d.id,
      title: d.title,
      description: d.description,
      courseId: d.courseId,
      courseName: courses.find((c) => c.id === d.courseId)?.name ?? "",
      groupId: d.groupId,
      groupName: groups.find((g) => g.id === d.groupId)?.name ?? null,
      cards: d._count.cards,
      updatedAt: d.updatedAt.toISOString(),
    })),
    reviewedCards: learnedByDeck.length,
  });
}

/** { title, courseId, groupId?, description?, text } — text: har qatorda "so'z - tarjima - misol". */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
  const courseId = typeof body.courseId === "string" ? body.courseId : "";
  const groupId = typeof body.groupId === "string" && body.groupId ? body.groupId : null;
  if (!title || !courseId) return NextResponse.json({ error: "Nomi va kursni tanlang" }, { status: 400 });
  if (groupId && !(await canAccessGroup(session, groupId))) return forbidden();
  if (session.role === "TEACHER") {
    const ok = await prisma.group.findFirst({ where: { courseId, teacher: { userId: session.userId } }, select: { id: true } });
    if (!ok) return forbidden();
  }
  const cards = parseCards(typeof body.text === "string" ? body.text : "");
  if (cards.length === 0) return NextResponse.json({ error: "Kamida bitta kartochka kiriting: so'z - tarjima" }, { status: 400 });
  const deck = await prisma.flashcardDeck.create({
    data: {
      title,
      courseId,
      groupId,
      description: typeof body.description === "string" ? body.description.trim().slice(0, 300) || null : null,
      createdById: session.userId,
      cards: { create: cards },
    },
  });
  return NextResponse.json({ id: deck.id, cards: cards.length }, { status: 201 });
}
