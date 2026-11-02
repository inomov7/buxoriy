import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { getCenterSettings } from "@/lib/center";
import { contractPdf, DEFAULT_CONTRACT_TERMS } from "@/lib/pdf";

/** O‘quvchi shartnomasi PDF: ?courseId (bo‘lmasa — faol guruhidagi kurs). Shartlar — Sozlamalarda. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ studentId: string }> }) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const { studentId } = await params;
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      id: true,
      createdAt: true,
      parentName: true,
      user: { select: { firstName: true, lastName: true, phone: true } },
      groupStudents: { where: { isActive: true }, select: { joinedAt: true, group: { select: { course: { select: { id: true, name: true, price: true } } } } } },
    },
  });
  if (!student) return NextResponse.json({ error: "O‘quvchi topilmadi" }, { status: 404 });
  const courseId = req.nextUrl.searchParams.get("courseId");
  const m = student.groupStudents.find((g) => !courseId || g.group.course.id === courseId) ?? student.groupStudents[0];
  const course = m?.group.course ?? (courseId ? await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, name: true, price: true } }) : null);
  if (!course) return NextResponse.json({ error: "O‘quvchi hech qaysi guruhda emas — kursni tanlang" }, { status: 400 });
  const s = await getCenterSettings();
  const bytes = await contractPdf({
    centerName: s.centerName,
    centerAddress: s.address,
    centerPhone: s.phone,
    number: `${new Date().getFullYear()}-${student.id.slice(-5).toUpperCase()}`,
    student: `${student.user.firstName} ${student.user.lastName}`.trim(),
    studentPhone: student.user.phone,
    parent: student.parentName,
    course: course.name,
    monthlyPrice: course.price,
    startDate: m?.joinedAt ?? student.createdAt,
    terms: s.contractTerms?.trim() || DEFAULT_CONTRACT_TERMS,
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="shartnoma-${student.id.slice(-5)}.pdf"` },
  });
}
