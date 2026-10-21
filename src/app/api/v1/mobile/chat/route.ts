import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";
import { ChatInputError, createChatMessage, serializeMobileMessage, staffMessageInclude } from "@/lib/chat";
import { notifyChatMessage } from "@/lib/notify";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const requestedGroupId = req.nextUrl.searchParams.get("groupId");
    const group = requestedGroupId
      ? (student.groupStudents.find((gs) => gs.groupId === requestedGroupId)?.group || student.groupStudents[0]?.group)
      : student.groupStudents[0]?.group;
    if (!group) {
      return NextResponse.json([]);
    }

    const chatRoom = await prisma.chatRoom.findUnique({
      where: { groupId: group.id },
      include: {
        messages: {
          where: { isDeleted: false },
          orderBy: { createdAt: "asc" },
          include: staffMessageInclude,
        },
      },
    });

    if (!chatRoom) {
      return NextResponse.json([]);
    }

    const response = chatRoom.messages.map((m) => serializeMobileMessage(m, student.userId, group.id));

    return NextResponse.json(response);
  } catch (error: any) {
    console.error("Chat API error:", error);
    return NextResponse.json({ error: "Chat xabarlarini yuklashda xatolik" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const requestedGroupId = body.groupId || req.nextUrl.searchParams.get("groupId");
    const group = requestedGroupId
      ? (student.groupStudents.find((gs) => gs.groupId === requestedGroupId)?.group || student.groupStudents[0]?.group)
      : student.groupStudents[0]?.group;
    if (!group) {
      return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
    }

    let chatRoom = await prisma.chatRoom.findUnique({ where: { groupId: group.id } });
    if (!chatRoom) {
      chatRoom = await prisma.chatRoom.create({ data: { groupId: group.id } });
    }

    const audioDuration = body.audioDuration ?? body.audio_duration ?? null;
    let message;
    try {
      message = await createChatMessage({
        chatRoomId: chatRoom.id,
        senderId: student.userId,
        content: body.content,
        attachmentUrl: body.attachmentUrl || body.attachment_url,
        audioDuration,
        replyToId: body.replyToId ?? body.reply_to_id,
      });
    } catch (e) {
      if (e instanceof ChatInputError) {
        return NextResponse.json({ error: e.message }, { status: 400 });
      }
      throw e;
    }

    void notifyChatMessage(message).catch((e) => console.error("Chat notify error:", e));

    return NextResponse.json(serializeMobileMessage(message, student.userId, group.id));
  } catch (error) {
    console.error("Post chat error:", error);
    return NextResponse.json({ error: "Xabar yuborishda xatolik" }, { status: 500 });
  }
}
