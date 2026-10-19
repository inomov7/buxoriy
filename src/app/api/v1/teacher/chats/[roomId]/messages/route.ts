import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessChatRoom, forbidden } from "@/lib/api-auth";
import { ChatInputError, createChatMessage, serializeStaffMessage, staffMessageInclude } from "@/lib/chat";
import { notifyChatMessage } from "@/lib/notify";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;
    const { roomId } = await params;
    if (!(await canAccessChatRoom(session, roomId))) return forbidden();

    const messages = await prisma.message.findMany({
      where: { chatRoomId: roomId, isDeleted: false },
      include: staffMessageInclude,
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json(messages.map(serializeStaffMessage));
  } catch (error) {
    console.error("Chat messages GET error:", error);
    return NextResponse.json({ error: "Xabarlarni yuklashda xatolik yuz berdi" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;
    const { roomId } = await params;
    if (!(await canAccessChatRoom(session, roomId))) return forbidden();

    const body = await req.json().catch(() => ({}));
    const message = await createChatMessage({
      chatRoomId: roomId,
      senderId: session.userId,
      content: body.content,
      attachmentUrl: body.attachmentUrl,
      audioDuration: body.audioDuration,
    });

    // O'quvchilarga push bildirishnoma (fon rejimida, javobni kutdirmaydi)
    void notifyChatMessage(message).catch((e) => console.error("Chat notify error:", e));

    return NextResponse.json(serializeStaffMessage(message), { status: 201 });
  } catch (error) {
    if (error instanceof ChatInputError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Chat message POST error:", error);
    return NextResponse.json({ error: "Xabar yuborishda xatolik yuz berdi" }, { status: 500 });
  }
}
