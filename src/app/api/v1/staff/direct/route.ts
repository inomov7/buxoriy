import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/** Shaxsiy yozishmalar ro'yxati: ustoz — o'ziga yozilganlar, direktor — hammasi. */
export async function GET() {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const threads = await prisma.directThread.findMany({
    where: session.role === "TEACHER" ? { teacherUserId: session.userId } : {},
    orderBy: { lastMessageAt: "desc" },
    take: 200,
    include: {
      student: { select: { id: true, userId: true, user: { select: { firstName: true, lastName: true } } } },
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  const unread = await prisma.directMessage.groupBy({
    by: ["threadId"],
    where: { threadId: { in: threads.map((t) => t.id) }, readAt: null, thread: { teacherUserId: session.userId } },
    _count: true,
  });
  const unreadMap = new Map(unread.map((u) => [u.threadId, u._count]));
  return NextResponse.json(
    threads.map((t) => ({
      id: t.id,
      studentId: t.student.id,
      studentName: `${t.student.user.firstName} ${t.student.user.lastName}`,
      last: t.messages[0]?.content ?? "",
      lastFromStudent: t.messages[0]?.senderId === t.student.userId,
      lastMessageAt: t.lastMessageAt.toISOString(),
      unread: unreadMap.get(t.id) ?? 0,
    }))
  );
}
