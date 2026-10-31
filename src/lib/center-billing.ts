import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Center, CenterInvoice } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { PLANS, type PlanId } from "@/lib/plans";

/**
 * Platforma moliyasi: markazlarning oylik ijara hisob-fakturalari, MRR tarixi va markaz hodisalari.
 * Faqat Creator ishlatadi (systemPrisma — markazlar bo‘ylab).
 */

export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthEnd = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m, 0, 23, 59, 59, 999);
};
const addMonths = (d: Date, n: number) => {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
};

export async function logCenterEvent(
  centerId: string,
  type: "CREATED" | "PLAN_CHANGED" | "SUSPENDED" | "ACTIVATED",
  data: { fromPlan?: string; toPlan?: string; fromPrice?: number; toPrice?: number; note?: string } = {}
) {
  await systemPrisma.centerEvent.create({ data: { centerId, type, ...data } });
}

/** Hodisasi yo‘q eski markazlar uchun "CREATED" yozuvi (MRR tarixi to‘g‘ri chiqishi uchun). */
async function backfillEvents(centers: Center[]) {
  const withEvents = new Set(
    (await systemPrisma.centerEvent.groupBy({ by: ["centerId"], where: { centerId: { in: centers.map((c) => c.id) } } })).map(
      (g) => g.centerId
    )
  );
  for (const c of centers) {
    if (withEvents.has(c.id)) continue;
    await systemPrisma.centerEvent.create({
      data: { centerId: c.id, type: "CREATED", toPlan: c.plan, toPrice: c.monthlyPrice, createdAt: c.createdAt },
    });
    if (c.status === "SUSPENDED") await logCenterEvent(c.id, "SUSPENDED");
  }
}

/** Har oy boshida faol markazlarga hisob-faktura (summa 0 bo‘lsa — yaratilmaydi). */
export async function ensureMonthlyInvoices(now = new Date()) {
  const period = monthKey(now);
  const centers = await systemPrisma.center.findMany({ where: { status: "ACTIVE", monthlyPrice: { gt: 0 } } });
  let created = 0;
  for (const c of centers) {
    // To‘lov muddati oldindan qoplangan bo‘lsa — shu oy uchun faktura kerak emas
    if (c.paidUntil && c.paidUntil >= monthEnd(period)) continue;
    const exists = await systemPrisma.centerInvoice.findUnique({ where: { centerId_period: { centerId: c.id, period } } });
    if (exists) continue;
    await systemPrisma.centerInvoice.create({
      data: { centerId: c.id, period, amount: c.monthlyPrice, dueDate: new Date(now.getFullYear(), now.getMonth(), 10) },
    });
    created++;
  }
  return created;
}

/** To‘landi: markaz to‘lov muddati shu oy oxirigacha (yoki keyingi oyga) uzayadi. */
export async function markInvoicePaid(invoice: CenterInvoice, method: string) {
  const center = await systemPrisma.center.findUniqueOrThrow({ where: { id: invoice.centerId } });
  const periodEnd = monthEnd(invoice.period);
  const base = center.paidUntil && center.paidUntil > periodEnd ? addMonths(center.paidUntil, 1) : periodEnd;
  await systemPrisma.$transaction([
    systemPrisma.centerInvoice.update({ where: { id: invoice.id }, data: { status: "PAID", paidAt: new Date(), method } }),
    // Birinchi to‘lov bilan sinov davri tugaydi
    systemPrisma.center.update({ where: { id: center.id }, data: { paidUntil: base, isTrial: false } }),
  ]);
  return base;
}

/** So‘nggi N oy: MRR, tushum, yangi va ketgan markazlar + tarif o‘zgarishlari. */
export async function billingOverview(months = 12) {
  const centers = await systemPrisma.center.findMany();
  await backfillEvents(centers);
  const [events, paid] = await Promise.all([
    systemPrisma.centerEvent.findMany({ orderBy: { createdAt: "asc" } }),
    systemPrisma.centerInvoice.findMany({ where: { status: "PAID", paidAt: { not: null } }, select: { amount: true, paidAt: true } }),
  ]);
  const now = new Date();
  const keys = Array.from({ length: months }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1)));

  const series = keys.map((key) => {
    const end = monthEnd(key);
    // Har bir markazning shu oy oxiridagi holati hodisalardan qayta tiklanadi
    const state = new Map<string, { active: boolean; price: number }>();
    for (const e of events) {
      if (e.createdAt > end) break;
      const cur = state.get(e.centerId) ?? { active: false, price: 0 };
      if (e.type === "CREATED") state.set(e.centerId, { active: true, price: e.toPrice ?? 0 });
      else if (e.type === "PLAN_CHANGED") state.set(e.centerId, { ...cur, price: e.toPrice ?? cur.price });
      else if (e.type === "SUSPENDED") state.set(e.centerId, { ...cur, active: false });
      else if (e.type === "ACTIVATED") state.set(e.centerId, { ...cur, active: true });
    }
    const active = [...state.values()].filter((s) => s.active);
    const inMonth = (d: Date) => monthKey(d) === key;
    return {
      month: key,
      mrr: active.reduce((s, c) => s + c.price, 0),
      activeCenters: active.length,
      revenue: paid.filter((p) => p.paidAt && inMonth(p.paidAt)).reduce((s, p) => s + p.amount, 0),
      newCenters: events.filter((e) => e.type === "CREATED" && inMonth(e.createdAt)).length,
      churned: events.filter((e) => e.type === "SUSPENDED" && inMonth(e.createdAt)).length,
    };
  });

  const names = new Map(centers.map((c) => [c.id, c.name]));
  const changes = events
    .filter((e) => e.type !== "CREATED" || e.createdAt > new Date(now.getTime() - 90 * 86_400_000))
    .slice(-30)
    .reverse()
    .map((e) => ({
      id: e.id,
      centerId: e.centerId,
      centerName: names.get(e.centerId) ?? "—",
      type:
        e.type === "PLAN_CHANGED" ? ((e.toPrice ?? 0) >= (e.fromPrice ?? 0) ? "UPGRADE" : "DOWNGRADE") : e.type,
      fromPlan: e.fromPlan,
      toPlan: e.toPlan,
      fromPrice: e.fromPrice,
      toPrice: e.toPrice,
      createdAt: e.createdAt.toISOString(),
    }));
  return { series, changes };
}

const planLabel = (p: string) => PLANS[p as PlanId]?.label ?? p;

/** Hisob-faktura PDF (lotin harflar — standart shrift). */
export async function invoicePdf(invoice: CenterInvoice, center: Center) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Hisob-faktura ${invoice.period}`);
  const page = doc.addPage([595, 842]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const safe = (t: string) => t.replace(/[ʻʼ‘’`]/g, "'").replace(/[^\x20-\x7E -ÿ–—•]/g, "");
  const ink = rgb(0.08, 0.075, 0.094);
  const violet = rgb(0.42, 0.28, 0.91);
  const muted = rgb(0.45, 0.45, 0.5);
  const { width, height } = page.getSize();
  page.drawRectangle({ x: 0, y: height - 120, width, height: 120, color: rgb(0.42, 0.28, 0.91) });
  page.drawText("Alif Edu", { x: 40, y: height - 55, size: 22, font: bold, color: rgb(1, 1, 1) });
  page.drawText(safe(`Hisob-faktura № ${invoice.period}-${center.code}`), { x: 40, y: height - 85, size: 14, font: regular, color: rgb(1, 1, 1) });

  let y = height - 170;
  const row = (label: string, value: string, strong = false) => {
    page.drawText(safe(label), { x: 40, y, size: 12, font: regular, color: muted });
    page.drawText(safe(value), { x: 260, y, size: 12, font: strong ? bold : regular, color: ink });
    y -= 26;
  };
  row("Mijoz (o'quv markazi)", center.name, true);
  row("Markaz kodi", center.code);
  row("Tarif", planLabel(center.plan));
  row("Davr", invoice.period);
  row("To'lov muddati", invoice.dueDate.toLocaleDateString("ru-RU"));
  row("Holat", invoice.status === "PAID" ? `To'langan (${invoice.paidAt?.toLocaleDateString("ru-RU") ?? ""})` : "To'lanmagan");
  y -= 10;
  page.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 1, color: rgb(0.88, 0.88, 0.92) });
  y -= 34;
  page.drawText("Jami:", { x: 40, y, size: 16, font: bold, color: ink });
  page.drawText(`${invoice.amount.toLocaleString("ru-RU").replace(/ /g, " ")} so'm`, { x: 260, y, size: 18, font: bold, color: violet });
  page.drawText(safe("CRM va mobil ilova ijarasi: server, yangilanishlar va texnik yordam narx ichida."), {
    x: 40,
    y: 80,
    size: 10,
    font: regular,
    color: muted,
  });
  return doc.save();
}
