import { createHash } from "crypto";
import type { ConversionStage, Prisma } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { MetaApiError, metaErrorText, sendConversionEvents } from "@/lib/meta";
import { notifyUsers } from "@/lib/notify";
import { openSecret } from "@/lib/secret-box";
import { ctxForCenter } from "@/lib/meta-settings";
import { telegramToUsers } from "@/lib/telegram";

/**
 * Meta Conversions API (CRM integratsiyasi): lid CRM'da qaysi bosqichga yetganini Meta'ga qaytaradi.
 * Shunda reklama "Conversion leads" optimizatsiyasi bilan faqat ariza qoldiradiganlarga emas,
 * haqiqatan sifatli / o‘qishga keladigan odamlarga ko‘rsatiladi.
 *
 * Faqat Meta lid formasidan kelgan lidlar (leadgen_id bor) yuboriladi. Har bir bosqich bir marta.
 * Meta 7 kundan eski hodisani qabul qilmaydi — bunday hodisalar o‘tkazib yuboriladi.
 */
export const STAGE_EVENT: Record<ConversionStage, string> = {
  LEAD: "Lead",
  QUALIFIED: "QualifiedLead",
  DISQUALIFIED: "DisqualifiedLead",
  ENROLLED: "Enrolled",
  PURCHASE: "Purchase",
};
export const STAGE_LABEL: Record<ConversionStage, string> = {
  LEAD: "Yangi lid",
  QUALIFIED: "Sifatli",
  DISQUALIFIED: "Sifatsiz",
  ENROLLED: "O‘quvchi bo‘ldi",
  PURCHASE: "To‘lov qildi",
};

const META_LEAD_ID = /^\d{12,20}$/;
const MAX_ATTEMPTS = 20;
const MAX_AGE_MS = 7 * 86_400_000 - 60 * 60_000; // Meta chegarasi 7 kun — 1 soat zaxira
const BATCH = 200;

/** Chaqiruvchining tranzaksiyasida ham ishlashi uchun minimal yozuvchi. */
interface OutboxWriter {
  metaConversionEvent: { createMany(args: { data: Prisma.MetaConversionEventCreateManyInput[]; skipDuplicates?: boolean }): Promise<unknown> };
}

/** Meta telefon formati: faqat raqamlar, mamlakat kodi bilan, SHA-256. */
function phoneHash(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? createHash("sha256").update(digits).digest("hex") : null;
}

/**
 * Bosqichni navbatga qo‘yish. Lid Meta'dan kelmagan yoki markazda CAPI yoqilmagan bo‘lsa — hech narsa qilmaydi.
 * `db` — tranzaksiya ichidan chaqirilsa shu tranzaksiya (to‘lov bekor bo‘lsa hodisa ham yozilmaydi).
 */
export async function queueConversion(leadId: string | null | undefined, stages: ConversionStage[], opts: { at?: Date; value?: number | null; db?: OutboxWriter } = {}) {
  if (!leadId || !stages.length) return 0;
  const lead = await systemPrisma.lead.findUnique({
    where: { id: leadId },
    select: { centerId: true, phone: true, adInfo: { select: { externalId: true } } },
  });
  const metaLeadId = lead?.adInfo?.externalId;
  if (!lead?.centerId || !metaLeadId || !META_LEAD_ID.test(metaLeadId)) return 0;
  const cfg = await systemPrisma.metaConversionConfig.findUnique({ where: { centerId: lead.centerId }, select: { enabled: true } });
  if (!cfg?.enabled) return 0;
  const at = opts.at ?? new Date();
  await (opts.db ?? systemPrisma).metaConversionEvent.createMany({
    data: stages.map((stage) => ({
      centerId: lead.centerId,
      leadId,
      metaLeadId,
      stage,
      eventTime: at,
      value: stage === "PURCHASE" ? opts.value ?? null : null,
      phoneHash: phoneHash(lead.phone),
    })),
    skipDuplicates: true, // har bosqich bir marta; tranzaksiyani buzmaydi
  });
  return stages.length;
}

function payload(events: { id: string; metaLeadId: string; stage: ConversionStage; eventTime: Date; value: number | null; phoneHash: string | null }[]) {
  const items = events.map((e) => ({
    event_name: STAGE_EVENT[e.stage],
    event_time: Math.floor(e.eventTime.getTime() / 1000),
    event_id: e.id,
    action_source: "system_generated",
    user_data: { lead_id: `__LEAD_${e.metaLeadId}__`, ...(e.phoneHash ? { ph: [e.phoneHash] } : {}) },
    custom_data: {
      event_source: "crm",
      lead_event_source: "Edu CRM",
      ...(e.stage === "PURCHASE" && e.value ? { value: e.value, currency: "UZS" } : {}),
    },
  }));
  // lead_id — 15–17 xonali butun son; JS number aniqligini yo‘qotmaslik uchun JSON'ga to‘g‘ridan-to‘g‘ri yoziladi
  return JSON.stringify(items).replace(/"__LEAD_(\d+)__"/g, "$1");
}

async function warnOwners(centerId: string, text: string) {
  const key = `meta-capi:${centerId}:${new Date().toISOString().slice(0, 10)}`;
  try {
    await systemPrisma.reminderLog.create({ data: { key } });
  } catch {
    return;
  }
  const owners = await systemPrisma.user.findMany({ where: { centerId, role: "OWNER", isActive: true }, select: { id: true } });
  const msg = `Lid natijalari Meta'ga yuborilmayapti: ${text}. Integratsiyalar → Conversions API sozlamasini tekshiring.`;
  await notifyUsers(owners.map((o) => o.id), { type: "ADMIN_MESSAGE", title: "Meta Conversions API xatosi", body: msg.slice(0, 240) }).catch(() => 0);
  await telegramToUsers(owners.map((o) => o.id), `⚠️ ${msg}`).catch(() => 0);
}

/** Navbatdagi hodisalarni markazlar bo‘yicha to‘plab yuborish (cron, har daqiqada). */
export async function processDueConversions(now = new Date()) {
  const due = await systemPrisma.metaConversionEvent.findMany({
    where: { status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: now }, attempts: { lt: MAX_ATTEMPTS } },
    orderBy: { createdAt: "asc" },
    take: BATCH,
  });
  if (!due.length) return 0;
  let sent = 0;
  const byCenter = new Map<string, typeof due>();
  for (const e of due) {
    if (!e.centerId) continue;
    byCenter.set(e.centerId, [...(byCenter.get(e.centerId) ?? []), e]);
  }
  for (const [centerId, events] of byCenter) {
    const cfg = await systemPrisma.metaConversionConfig.findUnique({ where: { centerId } });
    const skip = async (ids: string[], reason: string) =>
      ids.length && systemPrisma.metaConversionEvent.updateMany({ where: { id: { in: ids } }, data: { status: "SKIPPED", lastError: reason } });
    if (!cfg?.enabled) {
      await skip(events.map((e) => e.id), "Conversions API o‘chirilgan");
      continue;
    }
    const stale = events.filter((e) => now.getTime() - e.eventTime.getTime() > MAX_AGE_MS);
    await skip(stale.map((e) => e.id), "7 kundan eski — Meta qabul qilmaydi");
    const fresh = events.filter((e) => !stale.includes(e));
    if (!fresh.length) continue;

    // Ijara: parallel ishlovchi shu hodisalarni ikkinchi marta olmaydi
    const ids = fresh.map((e) => e.id);
    const claimed = await systemPrisma.metaConversionEvent.updateMany({
      where: { id: { in: ids }, status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: now } },
      data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + 10 * 60_000) },
    });
    if (claimed.count !== ids.length) continue; // boshqa ishlovchi oldi — keyingi aylanishda
    try {
      await sendConversionEvents(cfg.datasetId, openSecret(cfg.accessToken), payload(fresh), cfg.testEventCode, await ctxForCenter(centerId));
      await systemPrisma.$transaction([
        systemPrisma.metaConversionEvent.updateMany({ where: { id: { in: ids } }, data: { status: "SENT", sentAt: new Date(), lastError: null } }),
        systemPrisma.metaConversionConfig.update({ where: { id: cfg.id }, data: { lastSentAt: new Date(), lastError: null, lastErrorAt: null } }),
      ]);
      sent += ids.length;
    } catch (e) {
      const text = metaErrorText(e).slice(0, 500);
      const attempts = (fresh[0]?.attempts ?? 0) + 1;
      await systemPrisma.$transaction([
        systemPrisma.metaConversionEvent.updateMany({
          where: { id: { in: ids } },
          data: { status: "FAILED", lastError: text, nextAttemptAt: new Date(Date.now() + Math.min(2 ** attempts, 360) * 60_000) },
        }),
        systemPrisma.metaConversionConfig.update({ where: { id: cfg.id }, data: { lastError: text, lastErrorAt: new Date() } }),
      ]);
      if (e instanceof MetaApiError && (e.isTokenError || e.isPermissionError)) await warnOwners(centerId, text);
    }
  }
  return sent;
}
