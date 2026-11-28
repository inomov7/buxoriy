import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { mergeLeads, MergeError } from "@/lib/lead-merge";

/** { targetId, sourceIds: [] } — takroriy lidlarni asosiy lidga birlashtirish. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const targetId = typeof body?.targetId === "string" ? body.targetId : "";
  const sourceIds = Array.isArray(body?.sourceIds) ? body.sourceIds.filter((x: unknown): x is string => typeof x === "string").slice(0, 20) : [];
  if (!targetId || !sourceIds.length) return NextResponse.json({ error: "Asosiy lid va birlashtiriladiganlarni tanlang" }, { status: 400 });
  try {
    const lead = await mergeLeads(targetId, sourceIds, session.userId);
    await audit(session.userId, "LEAD_MERGE", "Lead", targetId, { newValue: { merged: sourceIds } });
    return NextResponse.json({ ok: true, leadId: lead.id });
  } catch (e) {
    if (e instanceof MergeError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
