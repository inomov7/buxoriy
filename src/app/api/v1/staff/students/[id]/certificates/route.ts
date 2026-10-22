import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { canAccessStudent } from "@/lib/staff-access";
import { newCertificateNumber } from "@/lib/certificates";
import { notifyUsers } from "@/lib/notify";

/** Sertifikat berish: { courseName, level?, score? } */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const { id } = await params;
  if (!(await canAccessStudent(session, id))) return forbidden();
  const body = await req.json().catch(() => ({}));
  const courseName = typeof body.courseName === "string" ? body.courseName.trim().slice(0, 120) : "";
  if (!courseName) return NextResponse.json({ error: "Kurs nomini kiriting" }, { status: 400 });
  const level = typeof body.level === "string" && body.level.trim() ? body.level.trim().slice(0, 40) : null;
  const scoreNum = Number(body.score);
  const score = body.score === "" || body.score == null || !Number.isFinite(scoreNum) ? null : Math.min(100, Math.max(0, Math.round(scoreNum)));

  let cert = null;
  for (let i = 0; i < 5 && !cert; i++) {
    try {
      cert = await prisma.certificate.create({
        data: { number: newCertificateNumber(), studentId: id, courseName, level, score, issuedById: session.userId },
      });
    } catch {
      // raqam band — qayta urinamiz
    }
  }
  if (!cert) return NextResponse.json({ error: "Sertifikat yaratib bo'lmadi" }, { status: 500 });
  await audit(session.userId, "CERTIFICATE_ISSUE", "Student", id, { newValue: { number: cert.number, courseName } });
  const student = await prisma.student.findUnique({ where: { id }, select: { userId: true } });
  if (student) {
    void notifyUsers([student.userId], {
      type: "GRADE",
      title: "Tabriklaymiz! Sertifikat berildi 🎓",
      body: `"${courseName}" kursi sertifikati ilovada — Profil → Sertifikatlar`,
      data: { screen: "certificates" },
    }).catch(() => {});
  }
  return NextResponse.json(cert, { status: 201 });
}
