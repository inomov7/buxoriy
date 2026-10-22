/**
 * Server ishga tushganda eslatmalar rejalashtiruvchisini yoqadi (har 60 soniyada).
 * DISABLE_INTERNAL_CRON=1 — tashqi cron (/api/v1/cron/reminders) ishlatilsa o'chiriladi.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.DISABLE_INTERNAL_CRON === "1") return;
  const g = globalThis as unknown as { __remindersTimer?: ReturnType<typeof setInterval> };
  if (g.__remindersTimer) return;
  const { runReminders } = await import("@/lib/reminders");
  const tick = () => runReminders().catch((e) => console.error("Eslatmalar xatosi:", e));
  g.__remindersTimer = setInterval(tick, 60_000);
  setTimeout(tick, 15_000);
}
