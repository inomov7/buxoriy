import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { canAccessStudent } from "@/lib/staff-access";
import { certificatePdfResponse } from "@/lib/certificates";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER", "CALL_CENTER"]);
  if (error) return error;
  const cert = await prisma.certificate.findUnique({ where: { id: (await params).id }, select: { id: true, studentId: true } });
  if (!cert) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  if (!(await canAccessStudent(session, cert.studentId))) return forbidden();
  return certificatePdfResponse(req, cert.id);
}
