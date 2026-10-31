import type { DayOfWeek } from "@prisma/client";
import { prisma } from "@/lib/db";

export const DAYS: DayOfWeek[] = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
export const DAY_SHORT: Record<DayOfWeek, string> = {
  MONDAY: "Du",
  TUESDAY: "Se",
  WEDNESDAY: "Ch",
  THURSDAY: "Pa",
  FRIDAY: "Ju",
  SATURDAY: "Sh",
  SUNDAY: "Ya",
};

const toMin = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h <= 23 && min <= 59 ? h * 60 + min : NaN;
};

export interface WeeklySlot {
  days: DayOfWeek[];
  startTime: string;
  endTime: string;
}

/** Forma qiymatlarini tekshirish: kunlar, "HH:MM" vaqtlar, davomiyligi 30 daqiqa – 5 soat. */
export function parseWeekly(body: Record<string, unknown>): WeeklySlot | { error: string } | null {
  if (body.days === undefined && body.startTime === undefined) return null;
  const days = Array.isArray(body.days) ? [...new Set(body.days.filter((d): d is DayOfWeek => DAYS.includes(d as DayOfWeek)))] : [];
  const startTime = String(body.startTime ?? "").trim();
  const endTime = String(body.endTime ?? "").trim();
  if (!days.length) return { error: "Dars kunlarini tanlang" };
  const s = toMin(startTime);
  const e = toMin(endTime);
  if (Number.isNaN(s) || Number.isNaN(e)) return { error: "Vaqtni HH:MM ko‘rinishida kiriting" };
  if (e - s < 30 || e - s > 300) return { error: "Dars 30 daqiqadan 5 soatgacha bo‘lishi kerak" };
  const pad = (t: string) => t.padStart(5, "0");
  return { days, startTime: pad(startTime), endTime: pad(endTime) };
}

export interface Conflict {
  kind: "teacher" | "room";
  group: string;
  day: DayOfWeek;
  time: string;
}

/** Shu vaqtda ustoz yoki xona boshqa faol guruhda band emasligini tekshirish. */
export async function findConflicts(input: { groupId?: string; teacherId: string; roomId: string | null; slot: WeeklySlot }): Promise<Conflict[]> {
  const others = await prisma.group.findMany({
    where: {
      status: "ACTIVE",
      ...(input.groupId ? { id: { not: input.groupId } } : {}),
      OR: [{ teacherId: input.teacherId }, ...(input.roomId ? [{ roomId: input.roomId }] : [])],
      schedules: { some: { dayOfWeek: { in: input.slot.days } } },
    },
    select: { name: true, teacherId: true, roomId: true, schedules: { select: { dayOfWeek: true, startTime: true, endTime: true } } },
  });
  const s = toMin(input.slot.startTime);
  const e = toMin(input.slot.endTime);
  const out: Conflict[] = [];
  for (const g of others) {
    for (const sch of g.schedules) {
      if (!input.slot.days.includes(sch.dayOfWeek)) continue;
      if (toMin(sch.startTime) < e && s < toMin(sch.endTime)) {
        const time = `${sch.startTime}–${sch.endTime}`;
        if (g.teacherId === input.teacherId) out.push({ kind: "teacher", group: g.name, day: sch.dayOfWeek, time });
        if (input.roomId && g.roomId === input.roomId) out.push({ kind: "room", group: g.name, day: sch.dayOfWeek, time });
      }
    }
  }
  return out;
}

export const conflictText = (c: Conflict[]) =>
  c
    .slice(0, 3)
    .map((x) => `${x.kind === "teacher" ? "Ustoz" : "Xona"} band: «${x.group}» ${DAY_SHORT[x.day]} ${x.time}`)
    .join("; ");
