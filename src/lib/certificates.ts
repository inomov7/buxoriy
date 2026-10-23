import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { certificatePdf } from "@/lib/pdf";
import { getCenterSettings } from "@/lib/center";

/** Sertifikat raqami: ALF-2026-XXXXXX */
export function newCertificateNumber() {
  const n = Math.floor(100000 + Math.random() * 900000);
  return `ALF-${new Date().getFullYear()}-${n}`;
}

/** Ommaviy tekshirish havolasi (QR ichida). */
export function verifyUrl(req: NextRequest, number: string) {
  const base = process.env.PUBLIC_BASE_URL || req.nextUrl.origin;
  return `${base}/verify/${encodeURIComponent(number)}`;
}

export async function certificatePdfResponse(req: NextRequest, id: string) {
  const cert = await prisma.certificate.findUnique({
    where: { id },
    include: { student: { select: { user: { select: { firstName: true, lastName: true, centerId: true } } } } },
  });
  if (!cert) return NextResponse.json({ error: "Sertifikat topilmadi" }, { status: 404 });
  const { centerName } = await getCenterSettings(cert.student.user.centerId);
  const bytes = await certificatePdf({
    number: cert.number,
    studentName: `${cert.student.user.firstName} ${cert.student.user.lastName}`,
    courseName: cert.courseName,
    level: cert.level,
    score: cert.score,
    issuedAt: cert.issuedAt,
    centerName,
    verifyUrl: verifyUrl(req, cert.number),
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="sertifikat-${cert.number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
