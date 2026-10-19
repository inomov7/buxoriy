import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

export async function GET() {
  try {
    const { error } = await authorize(["OWNER"]);
    if (error) return error;
    // 1. Fetch all active groups with teacher, students, and chatRoom
    const groups = await prisma.group.findMany({
      where: { status: "ACTIVE" },
      include: {
        teacher: { include: { user: true } },
        students: { where: { isActive: true } },
        chatRoom: {
          include: {
            messages: {
              orderBy: { createdAt: "desc" },
              take: 1,
              include: { sender: true },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // 2. Ensure each group has a chatRoom in DB
    const rooms = await Promise.all(
      groups.map(async (g) => {
        let room = g.chatRoom;
        if (!room) {
          room = await prisma.chatRoom.create({
            data: { groupId: g.id },
            include: {
              messages: {
                orderBy: { createdAt: "desc" },
                take: 1,
                include: { sender: true },
              },
            },
          });
        }

        const lastMsg = room.messages[0];
        const teacherName = g.teacher?.user
          ? `${g.teacher.user.firstName} ${g.teacher.user.lastName}`
          : "O'qituvchi";
        const isLastMsgAdmin = lastMsg?.sender?.role === "OWNER";

        return {
          id: room.id,
          groupId: g.id,
          name: `${g.name} (Guruh chati)`,
          groupName: g.name,
          type: "GROUP" as const,
          participants: `${teacherName}, ${g.students.length} ta o'quvchi`,
          lastMessage: lastMsg
            ? isLastMsgAdmin
              ? `[Admin]: ${lastMsg.content}`
              : `${lastMsg.sender?.firstName || "Foydalanuvchi"}: ${lastMsg.content}`
            : "Hali xabarlar yo'q",
          lastMessageTime: lastMsg
            ? new Date(lastMsg.createdAt).toLocaleTimeString("uz-UZ", {
                hour: "2-digit",
                minute: "2-digit",
              })
            : "--:--",
          unreadCount: 0,
        };
      })
    );

    return NextResponse.json(rooms);
  } catch (error: any) {
    console.error("Owner chats error:", error);
    return NextResponse.json(
      { error: "Chatlarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
