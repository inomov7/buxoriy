import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { publishChatEvent } from "@/lib/chat-events";

/** "Yozmoqda..." signali — bazaga yozilmaydi, faqat ochiq chatlarga uzatiladi. */
export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const group =
    student.groupStudents.find((gs) => gs.groupId === body.groupId)?.group ?? student.groupStudents[0]?.group;
  if (!group) return NextResponse.json({ success: false });
  const room = await prisma.chatRoom.findUnique({ where: { groupId: group.id }, select: { id: true } });
  if (room) {
    publishChatEvent({
      type: "typing",
      chatRoomId: room.id,
      userId: student.userId,
      name: student.user.firstName,
    });
  }
  return NextResponse.json({ success: true });
}
