import { NextRequest } from "next/server";
import { authorize, canAccessChatRoom, forbidden } from "@/lib/api-auth";
import { sseResponse } from "@/lib/chat-events";
import { loadMessage, serializeStaffMessage } from "@/lib/chat";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** CRM chat xonasining real vaqt oqimi (Server-Sent Events). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ roomId: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const { roomId } = await params;
  if (!(await canAccessChatRoom(session, roomId))) return forbidden();

  return sseResponse(req, roomId, async (e) => {
    if (e.type === "typing") {
      if (e.userId === session.userId) return null;
      return { event: "typing", data: { userId: e.userId, name: e.name } };
    }
    if (e.type === "deleted") return { event: "deleted", data: { id: e.messageId } };
    const m = e.messageId ? await loadMessage(e.messageId) : null;
    return m ? { event: "message", data: serializeStaffMessage(m) } : null;
  });
}
