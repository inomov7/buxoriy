import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { MAX_DISCOUNT } from "@/lib/pricing";

type Params = { params: Promise<{ studentId: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const { studentId } = await params;
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { discountPercent: true, discountNote: true } });
  if (!student) return NextResponse.json({ error: "O‘quvchi topilmadi" }, { status: 404 });
  return NextResponse.json({ percent: student.discountPercent, note: student.discountNote });
}

/** O‘quvchiga shaxsiy chegirma: { percent: 0–90, note? } (ruxsat: students.discount). */
export async function PUT(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { studentId } = await params;
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true, discountPercent: true } });
  if (!student) return NextResponse.json({ error: "O‘quvchi topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const percent = Math.round(Number(body.percent));
  if (!Number.isInteger(percent) || percent < 0 || percent > MAX_DISCOUNT) {
    return NextResponse.json({ error: `Chegirma 0–${MAX_DISCOUNT}% oralig‘ida` }, { status: 400 });
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) || null : null;
  await prisma.student.update({ where: { id: studentId }, data: { discountPercent: percent, discountNote: percent ? note : null } });
  await audit(session.userId, "STUDENT_DISCOUNT", "Student", studentId, { oldValue: { percent: student.discountPercent }, newValue: { percent, note } });
  return NextResponse.json({ percent, note: percent ? note : null });
}
