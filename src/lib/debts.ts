import { prisma, type ScopedClient } from "@/lib/db";

/**
 * Qarzdorlar: faol guruhdagi o‘quvchi, shu guruh kursi bo‘yicha abonementi tugagan yoki umuman yo‘q.
 * Muzlatilgan abonement qarz hisoblanmaydi. Summa — bir oylik narx (shaxsiy chegirma bilan).
 * So‘rovlar markaz bo‘yicha avtomatik filtrlangan (`prisma`).
 */
export interface Debtor {
  studentId: string;
  userId: string;
  name: string;
  phone: string;
  parentPhone: string | null;
  courseId: string;
  course: string;
  group: string;
  /** Abonement tugagan sana (yo‘q bo‘lsa — hech to‘lamagan) */
  endDate: Date | null;
  daysOverdue: number;
  amount: number;
}

export async function listDebtors(now = new Date(), db: ScopedClient = prisma): Promise<Debtor[]> {
  const memberships = await db.groupStudent.findMany({
    where: { isActive: true, group: { status: "ACTIVE" }, student: { user: { isActive: true } } },
    select: {
      joinedAt: true,
      group: { select: { name: true, course: { select: { id: true, name: true, price: true } } } },
      student: {
        select: {
          id: true,
          discountPercent: true,
          parentPhone: true,
          user: { select: { id: true, firstName: true, lastName: true, phone: true } },
          subscriptions: { select: { courseId: true, endDate: true, status: true }, orderBy: { endDate: "desc" } },
        },
      },
    },
  });

  const seen = new Set<string>();
  const out: Debtor[] = [];
  for (const m of memberships) {
    const course = m.group.course;
    const key = `${m.student.id}:${course.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const subs = m.student.subscriptions.filter((s) => s.courseId === course.id && s.status !== "CANCELLED");
    if (subs.some((s) => s.status === "FROZEN")) continue;
    const latest = subs[0];
    if (latest && latest.endDate >= now) continue;
    // Guruhga bugun qo‘shilgan, hali to‘lov qilinmagan o‘quvchini birinchi kundan qarzdor demaymiz
    const since = latest?.endDate ?? m.joinedAt;
    const daysOverdue = Math.floor((now.getTime() - since.getTime()) / 86_400_000);
    if (!latest && daysOverdue < 3) continue;
    const price = Math.round((course.price * (100 - (m.student.discountPercent ?? 0))) / 100);
    out.push({
      studentId: m.student.id,
      userId: m.student.user.id,
      name: `${m.student.user.firstName} ${m.student.user.lastName}`.trim(),
      phone: m.student.user.phone,
      parentPhone: m.student.parentPhone,
      courseId: course.id,
      course: course.name,
      group: m.group.name,
      endDate: latest?.endDate ?? null,
      daysOverdue,
      amount: price,
    });
  }
  return out.sort((a, b) => b.daysOverdue - a.daysOverdue);
}
