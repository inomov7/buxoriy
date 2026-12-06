import type { LeadStatus } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { isSmsConfigured, sendSms } from "@/lib/sms";
import { notifyUsers } from "@/lib/notify";
import { tashkentNow } from "@/lib/daily-report";

/**
 * Lidlarga avtomatik qayta murojaat: pul to‘lab olingan lid "o‘ylab ko‘raman" / "javob bermadi" / "rad etdi"
 * holatida unutilib ketmasin. Har qoida: holat + necha soatdan keyin + SMS va/yoki operatorga vazifa.
 * Vaqt lid shu holatga o‘tgan paytdan hisoblanadi; holat o‘zgarsa ketma-ketlik yangidan boshlanadi.
 * Faqat muddati yaqinda (3 kun ichida) kelgan lidlar — qoida yoqilganda eski bazaga ommaviy SMS ketmaydi.
 */

export const FOLLOW_UP_STATUSES = ["THINKING", "NO_ANSWER", "CALLBACK", "TRIAL_ATTENDED", "PAYMENT_PENDING", "REJECTED"] as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

export interface FollowUpRule {
  id: string;
  status: FollowUpStatus;
  afterHours: number;
  sms: boolean;
  task: boolean;
  text: string;
  enabled: boolean;
}

export const STATUS_LABEL: Record<FollowUpStatus, string> = {
  THINKING: "O‘ylab ko‘radi",
  NO_ANSWER: "Javob bermadi",
  CALLBACK: "Qayta qo‘ng‘iroq",
  TRIAL_ATTENDED: "Sinov darsiga keldi",
  PAYMENT_PENDING: "To‘lov kutilmoqda",
  REJECTED: "Rad etdi",
};

export const DEFAULT_FOLLOW_UPS: FollowUpRule[] = [
  { id: "thinking-2d", status: "THINKING", afterHours: 48, sms: true, task: true, enabled: false, text: "Assalomu alaykum, {ism}! {markaz}: {kurs} bo‘yicha savollaringiz qoldimi? Bepul sinov darsiga yozilish uchun qo‘ng‘iroq qiling: {telefon}" },
  { id: "noanswer-3h", status: "NO_ANSWER", afterHours: 3, sms: false, task: true, enabled: false, text: "" },
  { id: "noanswer-1d", status: "NO_ANSWER", afterHours: 24, sms: true, task: true, enabled: false, text: "Assalomu alaykum, {ism}! {markaz}dan arizangiz bo‘yicha qo‘ng‘iroq qildik. Qulay vaqtda qayta qo‘ng‘iroq qiling: {telefon}" },
  { id: "noanswer-3d", status: "NO_ANSWER", afterHours: 72, sms: false, task: true, enabled: false, text: "" },
  { id: "trial-1d", status: "TRIAL_ATTENDED", afterHours: 24, sms: false, task: true, enabled: false, text: "" },
  { id: "payment-1d", status: "PAYMENT_PENDING", afterHours: 24, sms: true, task: true, enabled: false, text: "{ism}, {markaz}: {kurs} guruhida joyingiz band qilingan. To‘lovni amalga oshirib, darslarni boshlang. Savol bo‘lsa: {telefon}" },
  { id: "rejected-30d", status: "REJECTED", afterHours: 720, sms: true, task: true, enabled: false, text: "Assalomu alaykum, {ism}! {markaz}da yangi guruhlar ochilmoqda. Bepul sinov darsiga taklif qilamiz: {telefon}" },
  { id: "rejected-60d", status: "REJECTED", afterHours: 1440, sms: true, task: false, enabled: false, text: "{ism}, {markaz}: {kurs} bo‘yicha maxsus taklif. Batafsil: {telefon}" },
];

const WINDOW_MS = 3 * 86_400_000;
const MAX_PER_RULE = 200;

/** Saqlangan qoidalar (noto‘g‘ri yozuvlar tashlab yuboriladi); hech narsa saqlanmagan bo‘lsa — namuna (o‘chiq). */
export function parseRules(raw: unknown): FollowUpRule[] {
  if (!Array.isArray(raw)) return DEFAULT_FOLLOW_UPS;
  return raw.flatMap((r): FollowUpRule[] => {
    if (!r || typeof r !== "object") return [];
    const x = r as Record<string, unknown>;
    const status = FOLLOW_UP_STATUSES.find((s) => s === x.status);
    const afterHours = Number(x.afterHours);
    if (!status || !Number.isInteger(afterHours) || afterHours < 1 || afterHours > 24 * 180) return [];
    const id = typeof x.id === "string" && /^[\w-]{1,40}$/.test(x.id) ? x.id : `${status.toLowerCase()}-${afterHours}h`;
    return [{ id, status, afterHours, sms: x.sms === true, task: x.task === true, enabled: x.enabled === true, text: typeof x.text === "string" ? x.text.slice(0, 480) : "" }];
  });
}

export function fillTemplate(text: string, v: { name: string; center: string; course?: string | null; phone?: string | null }) {
  return text
    .replaceAll("{ism}", v.name.split(" ")[0] || "")
    .replaceAll("{markaz}", v.center)
    .replaceAll("{kurs}", v.course || "kurslarimiz")
    .replaceAll("{telefon}", v.phone || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 480);
}

const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

let lastRun = 0;

/** Cron: har 5 daqiqada. `once` — kalit bo‘yicha bir martalik (ReminderLog). */
export async function processFollowUps(now = new Date(), once: (key: string) => Promise<boolean>) {
  if (now.getTime() - lastRun < 5 * 60_000 - 5_000) return 0;
  lastRun = now.getTime();
  const centers = await systemPrisma.centerSettings.findMany({
    where: { centerId: { not: null } },
    select: { centerId: true, centerName: true, phone: true, followUpRules: true, leadWorkStart: true, leadWorkEnd: true },
  });
  const hm = tashkentNow(now).hm;
  let actions = 0;
  for (const c of centers) {
    const rules = parseRules(c.followUpRules).filter((r) => r.enabled && (r.task || (r.sms && r.text)));
    if (!rules.length || !c.centerId) continue;
    const workTime = toMin(hm) >= toMin(c.leadWorkStart) && toMin(hm) < toMin(c.leadWorkEnd);
    for (const rule of rules) {
      // Mijozga SMS faqat ish vaqtida (kechasi 2 da SMS yubormaymiz); kutilgan lidlar ertalab ishlanadi
      if (rule.sms && !workTime) continue;
      const hi = new Date(now.getTime() - rule.afterHours * 3_600_000);
      const lo = new Date(hi.getTime() - WINDOW_MS);
      const leads = await systemPrisma.lead.findMany({
        where: {
          centerId: c.centerId,
          status: rule.status as LeadStatus,
          OR: [{ statusChangedAt: { gte: lo, lte: hi } }, { statusChangedAt: null, updatedAt: { gte: lo, lte: hi } }],
        },
        select: {
          id: true,
          name: true,
          phone: true,
          statusChangedAt: true,
          updatedAt: true,
          operatorId: true,
          operator: { select: { userId: true } },
          course: { select: { name: true } },
          callbacks: { where: { isCompleted: false }, select: { id: true }, take: 1 },
        },
        orderBy: { updatedAt: "asc" },
        take: MAX_PER_RULE,
      });
      for (const l of leads) {
        const since = l.statusChangedAt ?? l.updatedAt;
        if (!(await once(`fu:${l.id}:${rule.id}:${since.getTime()}`))) continue;
        actions++;
        const label = `${STATUS_LABEL[rule.status]} · ${rule.afterHours < 48 ? `${rule.afterHours} soat` : `${Math.round(rule.afterHours / 24)} kun`}`;
        if (rule.sms && rule.text && l.phone && isSmsConfigured()) {
          const text = fillTemplate(rule.text, { name: l.name, center: c.centerName, course: l.course?.name, phone: c.phone });
          await sendSms(l.phone, text, { purpose: "lead_followup", centerId: c.centerId }).catch(() => null);
        }
        if (!rule.task) continue;
        if (l.operatorId && l.operator) {
          // Ochiq qayta aloqa vazifasi bo‘lsa — ikkinchisi yaratilmaydi
          if (!l.callbacks.length) {
            await systemPrisma.callback.create({
              data: { leadId: l.id, operatorId: l.operatorId, scheduledAt: now, note: `Avtomatik eslatma: ${label}${rule.sms ? " (SMS yuborildi)" : ""}` },
            });
          }
          await notifyUsers([l.operator.userId], { type: "CALLBACK", title: "Lidga qayta murojaat vaqti", body: `${l.name} · ${l.phone} — ${label}`, data: { leadId: l.id } }).catch(() => 0);
        } else {
          // Operator biriktirilmagan — markaz operatorlari va adminlariga bildirishnoma
          const staff = await systemPrisma.user.findMany({ where: { centerId: c.centerId, isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } }, select: { id: true } });
          await notifyUsers(staff.map((s) => s.id), { type: "CALLBACK", title: "Lidga qayta murojaat vaqti", body: `${l.name} · ${l.phone} — ${label}`, data: { leadId: l.id } }).catch(() => 0);
        }
      }
    }
  }
  return actions;
}
