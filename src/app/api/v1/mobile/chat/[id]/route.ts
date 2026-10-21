import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { deleteChatMessage } from "@/lib/chat";

const DELETE_WINDOW_MS = 48 * 60 * 60 * 1000;

/** O'quvchi o'z xabarini o'chiradi (48 soat ichida) — hammada darhol yo'qoladi. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const { id } = await params;

  const message = await prisma.message.findUnique({
    where: { id },
    select: { id: true, senderId: true, chatRoomId: true, createdAt: true, isDeleted: true },
  });
  if (!message || message.isDeleted) return NextResponse.json({ error: "Xabar topilmadi" }, { status: 404 });
  if (message.senderId !== student.userId) {
    return NextResponse.json({ error: "Faqat o'z xabaringizni o'chira olasiz" }, { status: 403 });
  }
  if (Date.now() - message.createdAt.getTime() > DELETE_WINDOW_MS) {
    return NextResponse.json({ error: "48 soatdan eski xabarni o'chirib bo'lmaydi" }, { status: 400 });
  }

  await deleteChatMessage(message.id, message.chatRoomId);
  return NextResponse.json({ success: true });
}
