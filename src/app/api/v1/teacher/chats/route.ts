import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, groupScope } from "@/lib/api-auth";

export async function GET() {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;
    const groups = await prisma.group.findMany({
      where: { status: "ACTIVE", ...groupScope(session) },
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
        const isLastMsgAdmin = lastMsg?.sender?.role === "OWNER";

        return {
          id: room.id,
          groupId: g.id,
          name: `${g.name} (Guruh chati)`,
          groupName: g.name,
          participantsCount: g.students.length + 1,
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
        };
      })
    );

    return NextResponse.json(rooms);
  } catch (error: any) {
    console.error("Teacher chats GET error:", error);
    return NextResponse.json(
      { error: "Chatlarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
