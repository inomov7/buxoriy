import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { canAccessStudent } from "@/lib/staff-access";

/** Qo'shimcha ball (rag'bat): { points (-100..200), note } */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const { id } = await params;
  if (!(await canAccessStudent(session, id))) return forbidden();
  const body = await req.json().catch(() => ({}));
  const points = Math.round(Number(body.points));
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
  if (!Number.isFinite(points) || points === 0 || points < -100 || points > 200) {
    return NextResponse.json({ error: "Ball -100 dan 200 gacha bo'lishi kerak" }, { status: 400 });
  }
  if (!note) return NextResponse.json({ error: "Sababini yozing" }, { status: 400 });
  const event = await prisma.xpEvent.create({
    data: { studentId: id, type: "MANUAL", refId: randomUUID(), points, note },
  });
  await audit(session.userId, "XP_MANUAL", "Student", id, { newValue: { points, note } });
  return NextResponse.json(event, { status: 201 });
}
