import type { LessonOverride } from "@prisma/client";
import { prisma } from "@/lib/db";

/** Mahalliy sana kaliti: YYYY-MM-DD. */
export const dateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export interface AdjustedLesson {
  /** Darsning haqiqiy boshlanishi (ko‘chirilgan bo‘lsa — yangi vaqt) */
  at: Date;
  original: Date;
  moved: boolean;
  substituteTeacherId: string | null;
  reason: string | null;
}

/** Guruhlarning [from, to] oralig‘idagi o‘zgarishlari (asl sana bo‘yicha). */
export async function loadOverrides(groupIds: string[], from: Date, to: Date) {
  if (!groupIds.length) return new Map<string, LessonOverride>();
  const rows = await prisma.lessonOverride.findMany({ where: { groupId: { in: groupIds }, date: { gte: dateKey(from), lte: dateKey(to) } } });
  return new Map(rows.map((o) => [`${o.groupId}:${o.date}`, o]));
}

/** Jadval bo‘yicha darslarga o‘zgarishlarni qo‘llaydi: bekor qilingani chiqariladi, ko‘chirilgani yangi vaqtga o‘tadi. */
export function applyOverrides(groupId: string, occurrences: Date[], overrides: Map<string, LessonOverride>): AdjustedLesson[] {
  const out: AdjustedLesson[] = [];
  for (const at of occurrences) {
    const o = overrides.get(`${groupId}:${dateKey(at)}`);
    if (!o) {
      out.push({ at, original: at, moved: false, substituteTeacherId: null, reason: null });
      continue;
    }
    if (o.kind === "CANCEL") continue;
    out.push({
      at: o.kind === "MOVE" && o.newStart ? o.newStart : at,
      original: at,
      moved: o.kind === "MOVE",
      substituteTeacherId: o.substituteTeacherId,
      reason: o.reason,
    });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}
