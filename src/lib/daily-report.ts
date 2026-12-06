import { centerPrisma, systemPrisma } from "@/lib/db";
import { getCenterSettings } from "@/lib/center";
import { listDebtors } from "@/lib/debts";
import { operatorKpi } from "@/lib/operator-kpi";
import { notifyUsers } from "@/lib/notify";
import { telegramToUsers } from "@/lib/telegram";

/**
 * Egasiga kunlik hisobot (Telegram): bugungi lidlar manba bo‘yicha va sifati, javob vaqti, qo‘ng‘iroqlar,
 * yangi o‘quvchilar, to‘lovlar usul bo‘yicha, qaytarishlar, xarajat, reklama (1 lid narxi), qarzdorlar,
 * operatorlar reytingi va oy boshidan natija. Har markazga o‘z vaqtida, kuniga bir marta.
 */

const TZ = "Asia/Tashkent";
const PAID = ["SUCCESS", "PARTIAL"] as const;

const SOURCE: Record<string, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
  TELEGRAM: "Telegram",
  PHONE: "Telefon",
  WEBSITE: "Sayt",
  ADVERTISEMENT: "Reklama",
  REFERRAL: "Tavsiya",
  OTHER: "Boshqa",
};
const METHOD: Record<string, string> = { CASH: "naqd", BANK_CARD: "karta", CLICK: "Click", PAYME: "Payme", OTHER: "boshqa" };
const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];

const som = (n: number) => `${Math.round(n).toLocaleString("ru-RU")} so‘m`;

/** Toshkent bo‘yicha kun: YYYY-MM-DD, kun boshi va oxiri, soat:daqiqa. */
export function tashkentNow(now = new Date()) {
  const ymd = now.toLocaleDateString("en-CA", { timeZone: TZ });
  const hm = now.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  const start = new Date(`${ymd}T00:00:00+05:00`);
  return { ymd, hm, start, end: new Date(start.getTime() + 86_400_000) };
}

export async function buildDailyReport(centerId: string, now = new Date()) {
  const db = centerPrisma(centerId);
  const { ymd, start, end } = tashkentNow(now);
  const monthStart = new Date(`${ymd.slice(0, 8)}01T00:00:00+05:00`);
  const cfg = await getCenterSettings(centerId);

  const [leads, calls, newStudents, payments, refunds, expenses, spend, monthPayments, monthNewStudents, debtors, kpi] = await Promise.all([
    db.lead.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { source: true, quality: true, assignedAt: true, createdAt: true, firstContactAt: true, slaWarnedAt: true } }),
    db.phoneCall.findMany({ where: { startedAt: { gte: start, lt: end } }, select: { direction: true, status: true } }),
    db.student.count({ where: { createdAt: { gte: start, lt: end } } }),
    db.payment.findMany({ where: { status: { in: [...PAID] }, paidAt: { gte: start, lt: end } }, select: { amount: true, provider: true } }),
    db.payment.findMany({ where: { status: "REFUNDED", refundedAt: { gte: start, lt: end } }, select: { amount: true } }),
    db.expense.aggregate({ where: { date: { gte: start, lt: end } }, _sum: { amount: true } }),
    db.adSpend.aggregate({ where: { date: ymd }, _sum: { spend: true } }),
    db.payment.aggregate({ where: { status: { in: [...PAID] }, paidAt: { gte: monthStart, lt: end } }, _sum: { amount: true } }),
    db.student.count({ where: { createdAt: { gte: monthStart, lt: end } } }),
    listDebtors(now, db),
    operatorKpi(start, end, undefined, db),
  ]);

  const [d, m] = [Number(ymd.slice(8, 10)), Number(ymd.slice(5, 7))];
  const lines: string[] = [`📊 ${cfg.centerName} — ${d}-${MONTHS[m - 1]}, kunlik hisobot`, ""];

  // Lidlar
  const bySource = new Map<string, number>();
  for (const l of leads) bySource.set(l.source, (bySource.get(l.source) ?? 0) + 1);
  const sources = [...bySource.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${SOURCE[k] ?? k} ${v}`);
  lines.push(`🆕 Lidlar: ${leads.length}${sources.length ? ` (${sources.join(" · ")})` : ""}`);
  if (leads.length) {
    const q = leads.filter((l) => l.quality === "QUALIFIED").length;
    const u = leads.filter((l) => l.quality === "UNQUALIFIED").length;
    lines.push(`   ✓ sifatli ${q} · ✕ sifatsiz ${u} · baholanmagan ${leads.length - q - u}`);
    const resp = leads
      .filter((l) => l.firstContactAt)
      .map((l) => (l.firstContactAt!.getTime() - (l.assignedAt ?? l.createdAt).getTime()) / 60000)
      .filter((x) => x >= 0);
    const late = leads.filter((l) => l.slaWarnedAt).length;
    if (resp.length || late) {
      lines.push(`   ⏱ o‘rtacha javob: ${resp.length ? `${Math.round(resp.reduce((a, b) => a + b, 0) / resp.length)} daq` : "—"}${late ? ` · kechikkan: ${late}` : ""}`);
    }
  }

  // Qo‘ng‘iroqlar (IP-telefoniya ulangan bo‘lsa)
  if (calls.length) {
    const missed = calls.filter((c) => c.direction === "INBOUND" && c.status === "MISSED").length;
    lines.push(`📞 Qo‘ng‘iroqlar: ${calls.length}${missed ? ` (javobsiz kiruvchi: ${missed})` : ""}`);
  }

  lines.push(`🎓 Yangi o‘quvchilar: ${newStudents}`);

  // To‘lovlar
  const total = payments.reduce((a, p) => a + p.amount, 0);
  lines.push(`💰 To‘lovlar: ${payments.length} ta · ${som(total)}`);
  if (payments.length) {
    const byMethod = new Map<string, number>();
    for (const p of payments) byMethod.set(p.provider, (byMethod.get(p.provider) ?? 0) + p.amount);
    lines.push(`   ${[...byMethod.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${METHOD[k] ?? k} ${som(v)}`).join(" · ")}`);
  }
  if (refunds.length) lines.push(`↩️ Qaytarilgan: ${refunds.length} ta · ${som(refunds.reduce((a, r) => a + r.amount, 0))}`);
  if (expenses._sum.amount) lines.push(`💸 Xarajatlar: ${som(expenses._sum.amount)}`);

  // Reklama
  const ad = spend._sum.spend ?? 0;
  if (ad > 0) {
    const adLeads = leads.filter((l) => ["INSTAGRAM", "FACEBOOK", "ADVERTISEMENT"].includes(l.source));
    const adQ = adLeads.filter((l) => l.quality === "QUALIFIED").length;
    lines.push(
      `📣 Reklama: ${som(ad)}${adLeads.length ? ` · 1 lid ${som(ad / adLeads.length)}` : ""}${adQ ? ` · 1 sifatli lid ${som(ad / adQ)}` : ""}`
    );
  }

  if (debtors.length) lines.push(`⚠️ Qarzdorlar: ${debtors.length} nafar · ${som(debtors.reduce((a, x) => a + x.amount, 0))}`);

  // Operatorlar reytingi
  const top = kpi.rows
    .filter((r) => r.leads || r.payments || r.contacted)
    .sort((a, b) => b.revenue - a.revenue || b.newStudents - a.newStudents || b.contacted - a.contacted)
    .slice(0, 5);
  if (top.length) {
    lines.push("", "🏆 Operatorlar:");
    top.forEach((r, i) => {
      const parts = [r.newStudents ? `${r.newStudents} o‘quvchi` : null, r.revenue ? som(r.revenue) : null, `${r.leads} lid`, r.slaBreaches ? `${r.slaBreaches} kechikkan` : null].filter(Boolean);
      lines.push(`  ${i + 1}. ${r.name} — ${parts.join(" · ")}`);
    });
  }

  lines.push("", `📈 Oy boshidan: tushum ${som(monthPayments._sum.amount ?? 0)} · yangi o‘quvchilar ${monthNewStudents}`);
  return lines.join("\n");
}

/** Hisobot oladiganlar: sozlamada tanlanganlar, bo‘lmasa markazning barcha faol super adminlari. */
export async function dailyReportRecipients(centerId: string, selected: unknown) {
  const ids = Array.isArray(selected) ? selected.filter((x): x is string => typeof x === "string") : [];
  const users = await systemPrisma.user.findMany({
    where: { centerId, isActive: true, ...(ids.length ? { id: { in: ids }, role: { in: ["OWNER", "CALL_CENTER"] } } : { role: "OWNER" }) },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

export async function sendDailyReport(centerId: string, userIds: string[], now = new Date()) {
  const text = await buildDailyReport(centerId, now);
  const sent = await telegramToUsers(userIds, text);
  await notifyUsers(userIds, { type: "ADMIN_MESSAGE", title: "Kunlik hisobot", body: text.split("\n").slice(2, 8).join(" · ").slice(0, 240), data: { screen: "daily-report" } }).catch(() => 0);
  return { text, sent };
}

/** Cron (har daqiqa): sozlangan vaqt kelganda har markazga kuniga bir marta. */
export async function dailyReports(now = new Date(), once: (key: string) => Promise<boolean>) {
  const { ymd, hm } = tashkentNow(now);
  const centers = await systemPrisma.centerSettings.findMany({
    where: { dailyReportEnabled: true, centerId: { not: null } },
    select: { centerId: true, dailyReportTime: true, dailyReportUserIds: true },
  });
  let sent = 0;
  for (const c of centers) {
    const at = /^\d{2}:\d{2}$/.test(c.dailyReportTime) ? c.dailyReportTime : "21:00";
    // Vaqt kelgan, lekin 3 soatdan ko‘p o‘tmagan (server o‘chiq turgan bo‘lsa — ertasi kuni eskisi yuborilmaydi)
    if (hm < at || minutes(hm) - minutes(at) > 180) continue;
    if (!(await once(`daily-report:${c.centerId}:${ymd}`))) continue;
    const ids = await dailyReportRecipients(c.centerId!, c.dailyReportUserIds);
    if (!ids.length) continue;
    try {
      sent += (await sendDailyReport(c.centerId!, ids, now)).sent;
    } catch (e) {
      console.error("Kunlik hisobot xatosi:", e);
    }
  }
  return sent;
}

const minutes = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
