/**
 * Server ishga tushganda eslatmalar rejalashtiruvchisini yoqadi (har 60 soniyada).
 * DISABLE_INTERNAL_CRON=1 — tashqi cron (/api/v1/cron/reminders) ishlatilsa o'chiriladi.
 * Vercel / Netlify (serverless) — doimiy jarayon yo‘q: vazifalarni tashqi cron (cron-job.org / Vercel Cron) chaqiradi.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Mahalliy vaqt (eslatmalar "soat 9 dan keyin" va h.k.) — Toshkent. Vercel serverlari UTC'da va TZ'ni
  // sozlamada berib bo‘lmaydi, shuning uchun jarayon boshida o‘rnatiladi (Node har safar TZ'ni qayta o‘qiydi).
  const serverless = process.env.VERCEL === "1" || process.env.NETLIFY === "true" || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) || process.env.SERVERLESS === "1";
  if (serverless || !process.env.TZ) process.env.TZ = process.env.APP_TIMEZONE || "Asia/Tashkent";
  if (process.env.DISABLE_INTERNAL_CRON === "1" || serverless) return;
  const g = globalThis as unknown as { __remindersTimer?: ReturnType<typeof setInterval> };
  if (g.__remindersTimer) return;
  const { runReminders } = await import("@/lib/reminders");
  const tick = () => runReminders().catch((e) => console.error("Eslatmalar xatosi:", e));
  g.__remindersTimer = setInterval(tick, 60_000);
  setTimeout(tick, 15_000);
}
