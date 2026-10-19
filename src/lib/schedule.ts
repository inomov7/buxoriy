const DAY_INDEX: Record<string, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

/**
 * Haftalik jadval bo'yicha eng yaqin dars vaqti.
 * `graceMinutes` — dars boshlanganidan keyin ham shu muddat ichida "joriy" hisoblanadi.
 */
export function nextScheduledLesson(
  schedules: { dayOfWeek: string; startTime: string }[],
  now = new Date(),
  graceMinutes = 90
): Date | null {
  let best: Date | null = null;
  for (const s of schedules) {
    const day = DAY_INDEX[s.dayOfWeek];
    const [h, m] = s.startTime.split(":").map(Number);
    if (day === undefined || Number.isNaN(h)) continue;
    for (let offset = 0; offset <= 7; offset++) {
      const candidate = new Date(now);
      candidate.setDate(now.getDate() + offset);
      if (candidate.getDay() !== day) continue;
      candidate.setHours(h, m || 0, 0, 0);
      if (candidate.getTime() + graceMinutes * 60_000 < now.getTime()) continue;
      if (!best || candidate < best) best = candidate;
      break;
    }
  }
  return best;
}

/** Jadval bo'yicha [from, from + days) oralig'idagi barcha dars vaqtlari. */
export function scheduledOccurrences(
  schedules: { dayOfWeek: string; startTime: string }[],
  from = new Date(),
  days = 14
): Date[] {
  const result: Date[] = [];
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(from);
    day.setDate(from.getDate() + offset);
    for (const s of schedules) {
      if (DAY_INDEX[s.dayOfWeek] !== day.getDay()) continue;
      const [h, m] = s.startTime.split(":").map(Number);
      if (Number.isNaN(h)) continue;
      const at = new Date(day);
      at.setHours(h, m || 0, 0, 0);
      result.push(at);
    }
  }
  return result.sort((a, b) => a.getTime() - b.getTime());
}
