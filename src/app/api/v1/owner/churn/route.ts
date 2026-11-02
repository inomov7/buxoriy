import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { churnRisks } from "@/lib/analytics";

/** Ketish xavfi bor o‘quvchilar (ball, sabablar, ochiq vazifa). ?min=40 */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const min = Math.min(90, Math.max(10, Number(req.nextUrl.searchParams.get("min")) || 40));
  const risks = await churnRisks(min);
  return NextResponse.json({ min, risks, open: risks.filter((r) => r.followUp?.status === "OPEN").length });
}

/**
 * { action: "take", studentId, note? } — vazifa ochish (qo‘ng‘iroq qilish);
 * { action: "done", id, note } — natija yozib yopish.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;

  if (body.action === "take") {
    const risk = (await churnRisks(10)).find((r) => r.studentId === body.studentId);
    if (!risk) return NextResponse.json({ error: "O‘quvchida hozir xavf belgisi yo‘q" }, { status: 404 });
    if (risk.followUp?.status === "OPEN") return NextResponse.json({ error: "Bu o‘quvchi bo‘yicha vazifa allaqachon ochiq" }, { status: 409 });
    const f = await prisma.studentFollowUp.create({
      data: { studentId: risk.studentId, reason: risk.reasons.join("; "), riskScore: risk.score, note, createdById: session.userId },
    });
    await audit(session.userId, "FOLLOWUP_OPEN", "StudentFollowUp", f.id, { newValue: { studentId: risk.studentId, score: risk.score } });
    return NextResponse.json({ ok: true, id: f.id });
  }

  if (body.action === "done") {
    if (!note) return NextResponse.json({ error: "Suhbat natijasini yozing" }, { status: 400 });
    const f = await prisma.studentFollowUp.findFirst({ where: { id: String(body.id ?? ""), status: "OPEN" } });
    if (!f) return NextResponse.json({ error: "Ochiq vazifa topilmadi" }, { status: 404 });
    await prisma.studentFollowUp.update({ where: { id: f.id }, data: { status: "DONE", note, doneById: session.userId, doneAt: new Date() } });
    await audit(session.userId, "FOLLOWUP_DONE", "StudentFollowUp", f.id, { newValue: { note } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Noma’lum amal" }, { status: 400 });
}
