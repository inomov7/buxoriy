import { prisma } from "@/lib/db";

/**
 * So‘rovnoma kimga tegishli: o‘quvchining (yoki ota-onaning farzandining) faol guruhlari asosida.
 * Javobdagi ustoz — so‘rovnoma guruhining (yoki o‘quvchi birinchi guruhining) ustozi.
 */
export async function surveyTargetsFor(account: { userId: string; role: "student" | "parent" }) {
  const students =
    account.role === "student"
      ? await prisma.student.findMany({ where: { userId: account.userId }, select: { id: true } })
      : await prisma.student.findMany({ where: { parentLinks: { some: { parentUserId: account.userId } }, user: { isActive: true } }, select: { id: true } });
  const memberships = await prisma.groupStudent.findMany({
    where: { studentId: { in: students.map((s) => s.id) }, isActive: true, group: { status: "ACTIVE" } },
    select: { groupId: true, group: { select: { teacherId: true } } },
  });
  return {
    groupIds: memberships.map((m) => m.groupId),
    teacherFor: (groupId: string | null) => (groupId ? memberships.find((m) => m.groupId === groupId)?.group.teacherId : memberships[0]?.group.teacherId) ?? null,
  };
}

/** Kutilayotgan (javob berilmagan) so‘rovnomalar. */
export async function pendingSurveys(account: { userId: string; role: "student" | "parent" }) {
  const { groupIds } = await surveyTargetsFor(account);
  if (!groupIds.length) return [];
  return prisma.survey.findMany({
    where: {
      isActive: true,
      ...(account.role === "parent" ? { parents: true } : {}),
      OR: [{ audience: "ALL" }, { audience: "GROUP", groupId: { in: groupIds } }],
      responses: { none: { userId: account.userId } },
    },
    select: { id: true, title: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
}

/** NPS = tavsiya qiluvchilar (9–10) % − tanqidchilar (0–6) %. */
export function npsOf(scores: number[]) {
  if (!scores.length) return null;
  const promoters = scores.filter((s) => s >= 9).length;
  const detractors = scores.filter((s) => s <= 6).length;
  return Math.round(((promoters - detractors) / scores.length) * 100);
}
