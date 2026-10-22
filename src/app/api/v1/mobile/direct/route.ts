import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { notifyUsers } from "@/lib/notify";

/** Ustoz bilan shaxsiy yozishma (guruh ustozi). GET — xabarlar (ustoz xabarlari o'qilgan deb belgilanadi). */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const teacher = student.groupStudents[0]?.group.teacher;
  if (!teacher) return NextResponse.json({ error: "Guruh ustozi topilmadi" }, { status: 404 });

  const thread = await prisma.directThread.findUnique({
    where: { studentId_teacherUserId: { studentId: student.id, teacherUserId: teacher.userId } },
    include: { messages: { orderBy: { createdAt: "asc" }, take: 300 } },
  });
  if (thread) {
    await prisma.directMessage.updateMany({
      where: { threadId: thread.id, senderId: { not: student.userId }, readAt: null },
      data: { readAt: new Date() },
    });
  }
  return NextResponse.json({
    teacher: { name: `${teacher.user.firstName} ${teacher.user.lastName}`, avatar: teacher.user.avatar },
    messages: (thread?.messages ?? []).map((m) => ({
      id: m.id,
      content: m.content,
      isMe: m.senderId === student.userId,
      read: Boolean(m.readAt),
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const teacher = student.groupStudents[0]?.group.teacher;
  if (!teacher) return NextResponse.json({ error: "Guruh ustozi topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const content = typeof body.content === "string" ? body.content.trim().slice(0, 4000) : "";
  if (!content) return NextResponse.json({ error: "Xabar bo'sh" }, { status: 400 });

  const thread = await prisma.directThread.upsert({
    where: { studentId_teacherUserId: { studentId: student.id, teacherUserId: teacher.userId } },
    create: { studentId: student.id, teacherUserId: teacher.userId },
    update: { lastMessageAt: new Date() },
  });
  const message = await prisma.directMessage.create({
    data: { threadId: thread.id, senderId: student.userId, content },
  });
  void notifyUsers([teacher.userId], {
    type: "NEW_MESSAGE",
    title: `${student.user.firstName} ${student.user.lastName} (shaxsiy xabar)`,
    body: content.slice(0, 140),
    data: { screen: "direct", threadId: thread.id },
  }).catch(() => {});
  return NextResponse.json(
    { id: message.id, content, isMe: true, read: false, createdAt: message.createdAt.toISOString() },
    { status: 201 }
  );
}
