import { systemPrisma, type TxClient } from "@/lib/db";

/**
 * To‘lovning biriktiruvi: qaysi guruh va ustozga to‘langani, lidni qaysi operator olib kelgani.
 * To‘lov paytida yoziladi va keyin o‘zgarmaydi — o‘quvchi guruhini almashtirsa ham tarix to‘g‘ri qoladi
 * (ustoz oyligi, operator KPI, keyinchalik mobil ilova shu ma'lumotga tayanadi).
 *
 * Guruh tanlash tartibi: to‘lovda ko‘rsatilgan guruh → o‘quvchining shu kursdagi faol guruhi →
 * ustoz tasdig‘ini kutayotgan guruh so‘rovi.
 */
export async function resolvePaymentAttribution(tx: TxClient, studentId: string, courseId: string, groupId?: string | null) {
  let group: { id: string; teacherId: string } | null = null;
  if (groupId) {
    group = await tx.group.findFirst({ where: { id: groupId, courseId }, select: { id: true, teacherId: true } });
    if (!group) return { error: "Tanlangan guruh bu kursga tegishli emas" as const };
  } else {
    const gs = await tx.groupStudent.findFirst({
      where: { studentId, isActive: true, group: { courseId } },
      orderBy: { joinedAt: "desc" },
      select: { group: { select: { id: true, teacherId: true } } },
    });
    group = gs?.group ?? null;
    if (!group) {
      const pending = await tx.groupJoinRequest.findMany({
        where: { studentId, status: "PENDING" },
        orderBy: { createdAt: "desc" },
        select: { groupId: true },
      });
      if (pending.length) {
        const groups = await tx.group.findMany({ where: { id: { in: pending.map((p) => p.groupId) }, courseId }, select: { id: true, teacherId: true } });
        group = pending.map((p) => groups.find((g) => g.id === p.groupId)).find(Boolean) ?? null;
      }
    }
  }
  const student = await tx.student.findUnique({ where: { id: studentId }, select: { leadId: true } });
  const lead = student?.leadId ? await tx.lead.findUnique({ where: { id: student.leadId }, select: { operatorId: true } }) : null;
  return {
    groupId: group?.id ?? null,
    teacherId: group?.teacherId ?? null,
    salesOperatorId: lead?.operatorId ?? null,
    leadId: student?.leadId ?? null,
  };
}

/** O‘quvchi guruhga qo‘shildi — shu kurs bo‘yicha ustozi yozilmagan to‘lovlariga shu guruh/ustoz yoziladi. */
export async function attachPaymentsToGroup(studentId: string, groupId: string) {
  const group = await systemPrisma.group.findUnique({ where: { id: groupId }, select: { courseId: true, teacherId: true } });
  if (!group) return 0;
  const r = await systemPrisma.payment.updateMany({
    where: { studentId, courseId: group.courseId, teacherId: null },
    data: { groupId, teacherId: group.teacherId },
  });
  return r.count;
}
