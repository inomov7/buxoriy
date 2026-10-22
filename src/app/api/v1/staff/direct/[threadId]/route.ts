import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import type { JWTPayload } from "@/lib/auth";
import { notifyUsers } from "@/lib/notify";

type Params = { params: Promise<{ threadId: string }> };

async function load(session: JWTPayload, id: string) {
  const thread = await prisma.directThread.findUnique({
    where: { id },
    include: { student: { select: { id: true, userId: true, user: { select: { firstName: true, lastName: true } } } } },
  });
  if (!thread) return null;
  if (session.role === "TEACHER" && thread.teacherUserId !== session.userId) return "forbidden" as const;
  return thread;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const thread = await load(session, (await params).threadId);
  if (thread === "forbidden") return forbidden();
  if (!thread) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  if (thread.teacherUserId === session.userId) {
    await prisma.directMessage.updateMany({
      where: { threadId: thread.id, senderId: thread.student.userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
  const messages = await prisma.directMessage.findMany({ where: { threadId: thread.id }, orderBy: { createdAt: "asc" }, take: 500 });
  return NextResponse.json({
    id: thread.id,
    studentId: thread.student.id,
    studentName: `${thread.student.user.firstName} ${thread.student.user.lastName}`,
    canReply: thread.teacherUserId === session.userId,
    messages: messages.map((m) => ({
      id: m.id,
      content: m.content,
      fromStudent: m.senderId === thread.student.userId,
      read: Boolean(m.readAt),
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

/** Ustoz javobi: { content } — o'quvchiga push boradi. */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const thread = await load(session, (await params).threadId);
  if (thread === "forbidden") return forbidden();
  if (!thread) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  if (thread.teacherUserId !== session.userId) {
    return NextResponse.json({ error: "Faqat guruh ustozi javob bera oladi" }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const content = typeof body.content === "string" ? body.content.trim().slice(0, 4000) : "";
  if (!content) return NextResponse.json({ error: "Xabar bo'sh" }, { status: 400 });
  const [message] = await prisma.$transaction([
    prisma.directMessage.create({ data: { threadId: thread.id, senderId: session.userId, content } }),
    prisma.directThread.update({ where: { id: thread.id }, data: { lastMessageAt: new Date() } }),
  ]);
  void notifyUsers([thread.student.userId], {
    type: "NEW_MESSAGE",
    title: `${session.firstName} ${session.lastName} (ustoz)`,
    body: content.slice(0, 140),
    data: { screen: "direct" },
  }).catch(() => {});
  return NextResponse.json(
    { id: message.id, content, fromStudent: false, read: false, createdAt: message.createdAt.toISOString() },
    { status: 201 }
  );
}
