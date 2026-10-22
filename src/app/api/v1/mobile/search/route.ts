import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";

/** Ilova bo'ylab qidiruv: chat xabarlari, kutubxona, vazifalar, konspektlar, so'z kartochkalari. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) return NextResponse.json({ messages: [], library: [], homework: [], notes: [], cards: [] });

  const groupIds = student.groupStudents.map((g) => g.groupId);
  const courseIds = [...new Set(student.groupStudents.map((g) => g.group.courseId))];
  const like = { contains: q, mode: "insensitive" as const };

  const [messages, library, homework, notes, cards] = await Promise.all([
    prisma.message.findMany({
      where: { isDeleted: false, content: like, chatRoom: { groupId: { in: groupIds } } },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, content: true, createdAt: true, sender: { select: { firstName: true, lastName: true } } },
    }),
    prisma.libraryFile.findMany({
      where: { courseId: { in: courseIds }, OR: [{ title: like }, { description: like }] },
      take: 10,
      select: { id: true, title: true, type: true, url: true },
    }),
    prisma.homework.findMany({
      where: { groupId: { in: groupIds }, OR: [{ title: like }, { description: like }] },
      orderBy: { dueDate: "desc" },
      take: 10,
      select: { id: true, title: true, dueDate: true },
    }),
    prisma.lessonNote.findMany({
      where: { studentId: student.id, OR: [{ title: like }, { content: like }] },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: { id: true, title: true, content: true, updatedAt: true },
    }),
    prisma.flashcard.findMany({
      where: {
        deck: { courseId: { in: courseIds }, OR: [{ groupId: null }, { groupId: { in: groupIds } }] },
        OR: [{ front: like }, { back: like }],
      },
      take: 10,
      select: { id: true, front: true, back: true },
    }),
  ]);

  return NextResponse.json({
    messages: messages.map((m) => ({
      id: m.id,
      content: m.content,
      sender: `${m.sender.firstName} ${m.sender.lastName}`,
      createdAt: m.createdAt.toISOString(),
    })),
    library,
    homework: homework.map((h) => ({ ...h, dueDate: h.dueDate.toISOString() })),
    notes: notes.map((n) => ({ id: n.id, title: n.title, snippet: n.content.slice(0, 120), updatedAt: n.updatedAt.toISOString() })),
    cards,
  });
}
