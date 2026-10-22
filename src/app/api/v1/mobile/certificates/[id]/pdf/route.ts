import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { certificatePdfResponse } from "@/lib/certificates";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const cert = await prisma.certificate.findFirst({ where: { id: (await params).id, studentId: student.id } });
  if (!cert) return NextResponse.json({ error: "Sertifikat topilmadi" }, { status: 404 });
  return certificatePdfResponse(req, cert.id);
}
