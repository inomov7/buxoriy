import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ roomId: string }> }
) {
  try {
    const { roomId } = await params;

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
    const { roomId } = await params;
    const body = await req.json().catch(() => ({}));
    const content = (body.content || "").trim();

    if (!content) {
      return NextResponse.json(
        { error: "Xabar matni bo'sh bo'lishi mumkin emas" },
        { status: 400 }
      );
    }

    // Identify sender: from session or find default OWNER in DB
    const session = await getSession();
    let senderId = session?.userId;

    if (!senderId) {
      const adminUser = await prisma.user.findFirst({
        where: { role: "OWNER" },
      });
      senderId = adminUser?.id;
    }

    if (!senderId) {
      return NextResponse.json(
        { error: "Admin foydalanuvchisi topilmadi" },
        { status: 401 }
      );
    }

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
      { error: "Xabar yuborishda xatolik: " + error.message },
      { status: 500 }
    );
  }
}
