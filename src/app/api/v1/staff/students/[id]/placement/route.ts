import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { canAccessStudent } from "@/lib/staff-access";

/** Daraja testi natijasi: { courseName, kind: START|MID|END, score, maxScore, level?, note? } */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const { id } = await params;
  if (!(await canAccessStudent(session, id))) return forbidden();
  const body = await req.json().catch(() => ({}));
  const courseName = typeof body.courseName === "string" ? body.courseName.trim().slice(0, 120) : "";
  const kind = ["START", "MID", "END"].includes(body.kind) ? body.kind : null;
  const maxScore = Math.round(Number(body.maxScore));
  const score = Math.round(Number(body.score));
  if (!courseName || !kind) return NextResponse.json({ error: "Kurs va test turini tanlang" }, { status: 400 });
  if (!Number.isFinite(maxScore) || maxScore < 1 || !Number.isFinite(score) || score < 0 || score > maxScore) {
    return NextResponse.json({ error: "Ball noto'g'ri (0 ≤ ball ≤ maksimal)" }, { status: 400 });
  }
  const result = await prisma.placementResult.create({
    data: {
      studentId: id,
      courseName,
      kind,
      score,
      maxScore,
      level: typeof body.level === "string" && body.level.trim() ? body.level.trim().slice(0, 40) : null,
      note: typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : null,
      recordedById: session.userId,
    },
  });
  return NextResponse.json(result, { status: 201 });
}
