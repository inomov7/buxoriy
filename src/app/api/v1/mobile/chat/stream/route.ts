import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { sseResponse } from "@/lib/chat-events";
import { loadMessage, serializeMobileMessage } from "@/lib/chat";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** O'quvchi guruh chatining real vaqt oqimi (Server-Sent Events). */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });

  const requested = req.nextUrl.searchParams.get("groupId");
  const group =
    student.groupStudents.find((gs) => gs.groupId === requested)?.group ?? student.groupStudents[0]?.group;
  if (!group) return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });

  const room =
    (await prisma.chatRoom.findUnique({ where: { groupId: group.id } })) ??
    (await prisma.chatRoom.create({ data: { groupId: group.id } }));

  return sseResponse(req, room.id, async (e) => {
    if (e.type === "typing") {
      if (e.userId === student.userId) return null;
      return { event: "typing", data: { user_id: e.userId, name: e.name } };
    }
    if (e.type === "deleted") return { event: "deleted", data: { id: e.messageId } };
    const m = e.messageId ? await loadMessage(e.messageId) : null;
    if (!m) return null;
    return { event: "message", data: serializeMobileMessage(m, student.userId, group.id) };
  });
}
