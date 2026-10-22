import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { canAccessStudent } from "@/lib/staff-access";
import { growthSummary, monthKey, monthlyReport } from "@/lib/growth";

/** CRM: o'quvchining o'sish profili — ball, nishonlar, maqsad, mashq, hisobot, sertifikat va takliflar. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  if (!(await canAccessStudent(session, id))) return forbidden();

  const student = await prisma.student.findUnique({
    where: { id },
    select: {
      id: true,
      referralCode: true,
      user: { select: { firstName: true, lastName: true, phone: true, lastLoginAt: true, avatar: true } },
      groupStudents: { where: { isActive: true }, select: { groupId: true, group: { select: { name: true, course: { select: { name: true } } } } } },
    },
  });
  if (!student) return NextResponse.json({ error: "O'quvchi topilmadi" }, { status: 404 });

  const month = req.nextUrl.searchParams.get("month") ?? monthKey(new Date());
  const groupId = student.groupStudents[0]?.groupId ?? null;
  const [growth, report, practice, cards, absences, certificates, placement, referrals, promos, notesCount, xpLog] =
    await Promise.all([
      growthSummary(id, groupId),
      monthlyReport(id, month),
      prisma.practiceSession.findMany({ where: { studentId: id }, orderBy: { createdAt: "desc" }, take: 14 }),
      prisma.flashcardReview.groupBy({ by: ["box"], where: { studentId: id }, _count: true }),
      prisma.absenceNotice.findMany({ where: { studentId: id }, orderBy: { date: "desc" }, take: 20 }),
      prisma.certificate.findMany({ where: { studentId: id }, orderBy: { issuedAt: "desc" } }),
      prisma.placementResult.findMany({ where: { studentId: id }, orderBy: { takenAt: "asc" } }),
      prisma.referral.findMany({ where: { referrerId: id }, orderBy: { createdAt: "desc" } }),
      prisma.promoRedemption.findMany({
        where: { studentId: id },
        orderBy: { createdAt: "desc" },
        include: { promo: { select: { code: true, discountPercent: true, bonusDays: true } } },
      }),
      prisma.lessonNote.count({ where: { studentId: id } }),
      prisma.xpEvent.findMany({ where: { studentId: id }, orderBy: { createdAt: "desc" }, take: 15 }),
    ]);

  return NextResponse.json({
    student: {
      id: student.id,
      name: `${student.user.firstName} ${student.user.lastName}`,
      phone: student.user.phone,
      lastLoginAt: student.user.lastLoginAt?.toISOString() ?? null,
      referralCode: student.referralCode,
      groups: student.groupStudents.map((g) => ({ id: g.groupId, name: g.group.name, course: g.group.course.name })),
    },
    growth,
    report,
    practice,
    cards: {
      started: cards.reduce((s, c) => s + c._count, 0),
      learned: cards.filter((c) => c.box >= 4).reduce((s, c) => s + c._count, 0),
    },
    absences,
    certificates,
    placement,
    referrals,
    promos,
    notesCount,
    xpLog,
    canEdit: session.role !== "CALL_CENTER",
  });
}
