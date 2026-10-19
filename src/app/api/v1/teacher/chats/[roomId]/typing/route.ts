import { NextRequest, NextResponse } from "next/server";
import { authorize, canAccessChatRoom, forbidden } from "@/lib/api-auth";
import { publishChatEvent } from "@/lib/chat-events";

/** Ustoz/admin "yozmoqda..." signali. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ roomId: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const { roomId } = await params;
  if (!(await canAccessChatRoom(session, roomId))) return forbidden();
  publishChatEvent({
    type: "typing",
    chatRoomId: roomId,
    userId: session.userId,
    name: session.role === "OWNER" ? "Admin" : session.firstName,
  });
  return NextResponse.json({ success: true });
}
