import { systemPrisma } from "@/lib/db";
import { scheduledOccurrences } from "@/lib/schedule";
import { applyOverrides, dateKey } from "@/lib/overrides";

export interface TrialSlot {
  groupId: string;
  group: string;
  courseId: string;
  at: string;
  free: number;
}

/** Sinov darsi uchun bo‘sh vaqtlar: bo‘sh joyi bor faol guruhlarning yaqin 10 kundagi darslari (o‘zgarishlar hisobga olingan). */
export async function trialSlots(centerId: string, now = new Date()): Promise<TrialSlot[]> {
  const groups = await systemPrisma.group.findMany({
    where: { status: "ACTIVE", course: { centerId, isActive: true }, schedules: { some: {} } },
    select: {
      id: true,
      name: true,
      courseId: true,
      maxStudents: true,
      schedules: { select: { dayOfWeek: true, startTime: true } },
      _count: { select: { students: { where: { isActive: true } } } },
    },
  });
  const from = new Date(now.getTime() + 2 * 3600_000); // kamida 2 soat oldin
  const to = new Date(now.getTime() + 10 * 86_400_000);
  const rows = await systemPrisma.lessonOverride.findMany({ where: { groupId: { in: groups.map((g) => g.id) }, date: { gte: dateKey(now), lte: dateKey(to) } } });
  const overrides = new Map(rows.map((o) => [`${o.groupId}:${o.date}`, o]));
  const out: TrialSlot[] = [];
  for (const g of groups) {
    const free = g.maxStudents - g._count.students;
    if (free <= 0) continue;
    for (const l of applyOverrides(g.id, scheduledOccurrences(g.schedules, now, 10), overrides)) {
      if (l.at < from || l.at > to) continue;
      out.push({ groupId: g.id, group: g.name, courseId: g.courseId, at: l.at.toISOString(), free });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
