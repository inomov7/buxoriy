// Netlify rejalashtirilgan funksiyasi: CRM vazifalarini ishga tushiradi
// (eslatmalar, Meta/TikTok sinxroni, qayta murojaat, kunlik hisobot, zaxira…).
//
// Baza tejamkorligi (Neon bepul tarifi — oyiga 100 CU-soat, 5 daqiqa ishlatilmasa baza uxlaydi):
//  - ish vaqtida (CRON_ACTIVE_HOURS, standart 8-22, Toshkent — kechki darslar eslatmasi ham ulguradi) — har daqiqada;
//  - kechasi — har 30 daqiqada (baza uxlab, hisoblash soatlari tejaladi; zaxira va kechki lidlar baribir ishlanadi).
// Muhit o‘zgaruvchilari: CRON_SECRET (majburiy), CRON_ACTIVE_HOURS (masalan "8-22"), CRON_NIGHT_EVERY (daqiqa, standart 30).
export default async () => {
  const base = process.env.PUBLIC_BASE_URL || process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error("crm-cron: PUBLIC_BASE_URL/URL yoki CRON_SECRET yo‘q");
    return;
  }
  const now = new Date();
  const [h, m] = now
    .toLocaleTimeString("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit", hour12: false })
    .split(":")
    .map(Number);
  const [from, to] = (process.env.CRON_ACTIVE_HOURS || "8-22").split("-").map(Number);
  const night = !(h >= from && h < to);
  const every = Math.max(1, Number(process.env.CRON_NIGHT_EVERY) || 30);
  if (night && m % every !== 0) return;

  const res = await fetch(`${base.replace(/\/$/, "")}/api/v1/cron/reminders`, {
    method: "POST",
    headers: { "x-cron-secret": secret },
    signal: AbortSignal.timeout(25_000),
  }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
  if (!res.ok) console.error("crm-cron xatosi:", res.status, (await res.text()).slice(0, 200));
};

export const config = { schedule: "* * * * *" };
