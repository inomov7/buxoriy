import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";

/** Daraja testlari natijalari (o'sish grafigi uchun, eski → yangi). */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const items = await prisma.placementResult.findMany({ where: { studentId: student.id }, orderBy: { takenAt: "asc" } });
  return NextResponse.json(
    items.map((r) => ({ ...r, percent: r.maxScore ? Math.round((r.score / r.maxScore) * 100) : 0 }))
  );
}
