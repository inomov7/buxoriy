import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { approveJoinRequest, cancelJoinRequest, JoinRequestError, rejectJoinRequest } from "@/lib/join-requests";

/** { action: "approve" } | { action: "reject", reason } — ustoz (yoki super admin); { action: "cancel" } — yuborgan xodim. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER", "TEACHER"]);
  if (error) return error;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "approve" && session.role !== "CALL_CENTER") await approveJoinRequest(session, id);
    else if (body.action === "reject" && session.role !== "CALL_CENTER") await rejectJoinRequest(session, id, String(body.reason ?? ""));
    else if (body.action === "cancel" && session.role !== "TEACHER") await cancelJoinRequest(session, id);
    else return NextResponse.json({ error: "Bu amalga ruxsat yo‘q" }, { status: 403 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof JoinRequestError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
