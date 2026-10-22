import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";

export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const items = await prisma.certificate.findMany({ where: { studentId: student.id }, orderBy: { issuedAt: "desc" } });
  return NextResponse.json(items);
}
