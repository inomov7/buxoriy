import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessChatRoom, forbidden } from "@/lib/api-auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const { session, error } = await authorize(["OWNER"]);
    if (error) return error;
    const { roomId } = await params;
    if (!(await canAccessChatRoom(session, roomId))) return forbidden();

    const messages = await prisma.message.findMany({
      where: { chatRoomId: roomId },
      include: {
        sender: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
            avatar: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const formatted = messages.map((m) => {
      const isAdmin = m.sender.role === "OWNER";
      const isTeacher = m.sender.role === "TEACHER";

      let senderDisplayName = `${m.sender.firstName} ${m.sender.lastName}`;
      if (isAdmin) {
        senderDisplayName = "👑 Markaz Ma'muriyati (Admin)";
      } else if (isTeacher) {
        senderDisplayName = `${m.sender.firstName} ${m.sender.lastName} (Ustoz)`;
      }

      return {
        id: m.id,
        chatRoomId: m.chatRoomId,
        senderId: m.senderId,
        senderName: senderDisplayName,
        senderRole: m.sender.role,
        isAdmin,
        isTeacher,
        content: m.content,
        time: new Date(m.createdAt).toLocaleTimeString("uz-UZ", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        createdAt: m.createdAt.toISOString(),
      };
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Fetch chat messages error:", error);
    return NextResponse.json(
      { error: "Xabarlarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const { session, error } = await authorize(["OWNER"]);
    if (error) return error;
    const { roomId } = await params;
    if (!(await canAccessChatRoom(session, roomId))) return forbidden();
    const body = await req.json().catch(() => ({}));
    const content = (body.content || "").trim();

    if (!content) {
      return NextResponse.json(
        { error: "Xabar matni bo'sh bo'lishi mumkin emas" },
        { status: 400 }
      );
    }

    const senderId = session.userId;

    const message = await prisma.message.create({
      data: {
        chatRoomId: roomId,
        senderId,
        content,
      },
      include: {
        sender: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            role: true,
            avatar: true,
          },
        },
      },
    });

    const isAdmin = message.sender.role === "OWNER";
    const isTeacher = message.sender.role === "TEACHER";
    let senderDisplayName = `${message.sender.firstName} ${message.sender.lastName}`;
    if (isAdmin) {
      senderDisplayName = "👑 Markaz Ma'muriyati (Admin)";
    } else if (isTeacher) {
      senderDisplayName = `${message.sender.firstName} ${message.sender.lastName} (Ustoz)`;
    }

    return NextResponse.json(
      {
        id: message.id,
        chatRoomId: message.chatRoomId,
        senderId: message.senderId,
        senderName: senderDisplayName,
        senderRole: message.sender.role,
        isAdmin,
        isTeacher,
        content: message.content,
        time: new Date(message.createdAt).toLocaleTimeString("uz-UZ", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        createdAt: message.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("Send message error:", error);
    return NextResponse.json(
      { error: "Xabar yuborishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
