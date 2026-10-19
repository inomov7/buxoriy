import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";
import { ChatInputError, createChatMessage } from "@/lib/chat";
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
          orderBy: { createdAt: "asc" },
          include: { 
            sender: true,
            attachments: true,
          },
        },
      },
    });

    if (!chatRoom) {
      return NextResponse.json([]);
    }

    const response = chatRoom.messages.map((m) => {
      const isAdmin = m.sender.role === "OWNER";
      const isTeacher = m.sender.role === "TEACHER";
      const isMe = m.senderId === student.userId;
      let senderDisplayName = `${m.sender.firstName} ${m.sender.lastName}`;
      if (isAdmin) {
        senderDisplayName = "👑 Markaz Ma'muriyati (Admin)";
      } else if (isTeacher) {
        senderDisplayName = `${m.sender.firstName} ${m.sender.lastName} (Ustoz)`;
      }

      const isAudio = m.type === "AUDIO" || m.content.startsWith("🎤") || m.content.includes("Ovozli xabar");
      const isImage = m.type === "IMAGE";
      const attachment = m.attachments[0];

      return {
        id: m.id,
        group_id: group.id,
        sender_id: m.senderId,
        sender_name: senderDisplayName,
        sender_avatar: m.sender.avatar,
        content: m.content,
        type: isAudio ? "audio" : (isImage ? "image" : "text"),
        attachment_url: attachment?.url || null,
        attachment_name: attachment?.name || null,
        audio_duration: isAudio ? (attachment?.size || 15) : null,
        timestamp: m.createdAt.toISOString(),
        is_read: true,
        is_admin: isAdmin,
        is_teacher: isTeacher,
        is_me: isMe,
        reply_to_id: m.replyToId,
      };
    });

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
      });
    } catch (e) {
      if (e instanceof ChatInputError) {
        return NextResponse.json({ error: e.message }, { status: 400 });
      }
      throw e;
    }
    const isAudio = message.type === "AUDIO";
    const isImage = message.type === "IMAGE";

    void notifyChatMessage(message).catch((e) => console.error("Chat notify error:", e));

    return NextResponse.json({
      id: message.id,
      group_id: group.id,
      sender_id: message.senderId,
      sender_name: `${message.sender.firstName} ${message.sender.lastName}`,
      sender_avatar: message.sender.avatar,
      content: message.content,
      type: isAudio ? "audio" : (isImage ? "image" : "text"),
      attachment_url: message.attachments[0]?.url || null,
      attachment_name: message.attachments[0]?.name || null,
      audio_duration: isAudio ? message.attachments[0]?.size ?? null : null,
      timestamp: message.createdAt.toISOString(),
      is_read: true,
      is_me: true,
    });
  } catch (error) {
    console.error("Post chat error:", error);
    return NextResponse.json({ error: "Xabar yuborishda xatolik" }, { status: 500 });
  }
}
