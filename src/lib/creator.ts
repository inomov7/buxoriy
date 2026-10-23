import { systemPrisma } from "@/lib/db";
import { currentCenterId } from "@/lib/tenant";

/** Uzbek raqami: "90 123 45 67", "+998901234567" → "+998901234567" yoki null. */
export function normalizeUzPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("998") ? digits.slice(3) : digits;
  return local.length === 9 ? `+998${local}` : null;
}

/** Markaz kodi: lotin harf/raqam, 3–12 belgi, katta harfda. */
export function normalizeCenterCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase().replace(/\s+/g, "");
  return /^[A-Z0-9-]{3,12}$/.test(code) ? code : null;
}

const monthStart = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
};

/** Creator paneli uchun markaz ko‘rsatkichlari (barcha markazlar bo‘ylab — systemPrisma). */
export async function centerStats(centerId: string) {
  const since = monthStart();
  const [students, teachers, operators, owners, groups, revenue, lastLogin, leads] = await Promise.all([
    systemPrisma.user.count({ where: { centerId, role: "STUDENT", isActive: true } }),
    systemPrisma.user.count({ where: { centerId, role: "TEACHER", isActive: true } }),
    systemPrisma.user.count({ where: { centerId, role: "CALL_CENTER", isActive: true } }),
    systemPrisma.user.count({ where: { centerId, role: "OWNER" } }),
    systemPrisma.group.count({ where: { course: { centerId }, status: "ACTIVE" } }),
    systemPrisma.payment.aggregate({
      where: { student: { user: { centerId } }, status: { in: ["SUCCESS", "PARTIAL"] }, createdAt: { gte: since } },
      _sum: { amount: true },
    }),
    systemPrisma.user.aggregate({ where: { centerId }, _max: { lastLoginAt: true } }),
    systemPrisma.lead.count({ where: { centerId, createdAt: { gte: since } } }),
  ]);
  return {
    students,
    teachers,
    operators,
    owners,
    groups,
    monthRevenue: Number(revenue._sum.amount ?? 0),
    lastActivityAt: lastLogin._max.lastLoginAt?.toISOString() ?? null,
    monthLeads: leads,
  };
}

/** Tarif chegarasi: markazda faol o‘quvchilar soni to‘lgan bo‘lsa — xato matni, aks holda null. */
export async function studentCapacityError(): Promise<string | null> {
  const centerId = await currentCenterId();
  if (!centerId) return null;
  const center = await systemPrisma.center.findUnique({ where: { id: centerId }, select: { maxStudents: true } });
  if (!center) return null;
  const count = await systemPrisma.user.count({ where: { centerId, role: "STUDENT", isActive: true } });
  return count >= center.maxStudents
    ? `Tarifingiz bo‘yicha o‘quvchilar chegarasi (${center.maxStudents} ta) to‘ldi. Tarifni oshirish uchun platforma bilan bog‘laning.`
    : null;
}
