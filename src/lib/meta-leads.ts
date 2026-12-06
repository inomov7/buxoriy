import type { MetaPage, Prisma } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { ingestLead } from "@/lib/lead-intake";
import { fetchLead, listFormLeadIds, listLeadForms, MetaApiError, metaErrorText, platformName, type MetaForm } from "@/lib/meta";
import { notifyUsers } from "@/lib/notify";
import { openSecret } from "@/lib/secret-box";
import { ctxForPage } from "@/lib/meta-settings";
import { telegramToUsers } from "@/lib/telegram";
import { isCenterActive } from "@/lib/tenant";

/**
 * Meta lidlarining ishonchli qabul qilinishi:
 *  1) Webhook kelishi bilan hodisa "kirish qutisi"ga (MetaLeadEvent) yoziladi va darhol qayta ishlanadi.
 *  2) Xato bo‘lsa (tarmoq, limit, token) — eksponensial kutish bilan qayta urinadi (~1 hafta).
 *  3) Har 5 daqiqada zaxira sinxron: sahifa formalaridan oxirgi lidlar tortib olinadi — webhook kelmay
 *     qolsa ham lid yo‘qolmaydi. Reklama o‘chib-yonsa yoki yangi forma ochilsa ham hech narsa qayta ulanmaydi:
 *     obuna sahifa darajasida, formalar ro‘yxati har soatda yangilanadi.
 */

const MAX_ATTEMPTS = 30;
const SYNC_EVERY_MS = 5 * 60_000;
const FORMS_EVERY_MS = 60 * 60_000;
const SYNC_OVERLAP_MS = 15 * 60_000;
const ERROR_PAGE_RETRY_MS = 60 * 60_000;


function backoff(attempts: number) {
  // 1, 2, 4, 8 ... daqiqa, ko‘pi bilan 6 soat
  return Math.min(2 ** Math.max(0, attempts - 1), 360) * 60_000;
}

/** Hodisani kirish qutisiga yozish (bir xil leadgen_id ikkinchi marta yozilmaydi). Yangi bo‘lsa — id qaytaradi. */
export async function recordMetaLeadEvent(e: { leadgenId: string; pageId: string; formId?: string | null; adId?: string | null; via: "webhook" | "sync" }) {
  if (!/^\d{5,25}$/.test(e.leadgenId) || !/^\d{5,25}$/.test(e.pageId)) return null;
  const page = await systemPrisma.metaPage.findUnique({ where: { pageId: e.pageId }, select: { centerId: true, status: true, accessToken: true } });
  try {
    const ev = await systemPrisma.metaLeadEvent.create({
      data: {
        leadgenId: e.leadgenId,
        pageId: e.pageId,
        centerId: page?.centerId ?? null,
        formId: e.formId ?? null,
        adId: e.adId ?? null,
        via: e.via,
      },
      select: { id: true },
    });
    return ev.id;
  } catch (err) {
    if ((err as { code?: string }).code !== "P2002") throw err;
    // Allaqachon bor. Sahifa ulanmagan/uzilgan payt kelib o‘tkazib yuborilgan (yoki urinishlari tugagan) hodisa —
    // sahifa endi ulangan bo‘lsa qayta ochiladi, aks holda bu lid hech qachon CRM'ga tushmay qolardi.
    if (!page?.centerId || page.status === "DISCONNECTED" || !page.accessToken) return null;
    const reopened = await systemPrisma.metaLeadEvent.updateMany({
      where: {
        leadgenId: e.leadgenId,
        OR: [
          { status: "IGNORED", NOT: { lastError: { startsWith: "Meta lidni bermadi" } } },
          { status: "FAILED", attempts: { gte: MAX_ATTEMPTS } },
        ],
      },
      data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date(), lastError: null, centerId: page.centerId },
    });
    if (!reopened.count) return null;
    return (await systemPrisma.metaLeadEvent.findUnique({ where: { leadgenId: e.leadgenId }, select: { id: true } }))?.id ?? null;
  }
}

function fieldAnswers(lead: { field_data?: { name: string; values?: string[] }[] }) {
  return (lead.field_data ?? []).map((f) => ({ key: f.name, value: (f.values ?? []).join(", ") })).filter((a) => a.value);
}

async function formName(page: MetaPage, formId: string | null | undefined, token: string): Promise<string | null> {
  if (!formId) return null;
  const cached = ((page.forms as unknown as MetaForm[] | null) ?? []).find((f) => f.id === formId);
  if (cached) return cached.name;
  try {
    const forms = await listLeadForms(page.pageId, token, await ctxForPage(page));
    await systemPrisma.metaPage.update({ where: { id: page.id }, data: { forms: forms as unknown as Prisma.InputJsonValue, formsSyncedAt: new Date() } });
    return forms.find((f) => f.id === formId)?.name ?? null;
  } catch {
    return null;
  }
}

/** Sahifa xatosi: holat ERROR, egalariga kuniga bir marta xabar. */
async function markPageError(page: MetaPage, e: unknown) {
  const text = metaErrorText(e).slice(0, 500);
  const tokenBroken = e instanceof MetaApiError && e.isTokenError;
  await systemPrisma.metaPage.update({
    where: { id: page.id },
    data: { lastError: text, lastErrorAt: new Date(), ...(tokenBroken ? { status: "ERROR" as const } : {}) },
  });
  if (!tokenBroken || !page.centerId) return;
  const key = `meta-token:${page.id}:${new Date().toISOString().slice(0, 10)}`;
  try {
    await systemPrisma.reminderLog.create({ data: { key } });
  } catch {
    return; // bugun xabar berilgan
  }
  const owners = await systemPrisma.user.findMany({ where: { centerId: page.centerId, role: "OWNER", isActive: true }, select: { id: true } });
  const msg = `"${page.name}" sahifasidan lidlar kelmay qolishi mumkin: ${text}. Sozlamalar → Integratsiyalar bo‘limida qayta ulang.`;
  await notifyUsers(owners.map((o) => o.id), { type: "ADMIN_MESSAGE", title: "Facebook ulanishida muammo", body: msg.slice(0, 240) }).catch(() => 0);
  await telegramToUsers(owners.map((o) => o.id), `⚠️ ${msg}`).catch(() => 0);
}

/** Bitta hodisani qayta ishlash. Parallel ishlovchilar bir hodisani ikki marta olmaydi (ijara orqali). */
export async function processMetaEvent(eventId: string): Promise<"done" | "skipped" | "failed" | "ignored"> {
  const now = new Date();
  const claimed = await systemPrisma.metaLeadEvent.updateMany({
    where: { id: eventId, status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: now }, attempts: { lt: MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 }, nextAttemptAt: new Date(now.getTime() + 5 * 60_000) },
  });
  if (claimed.count === 0) return "skipped";
  const ev = await systemPrisma.metaLeadEvent.findUniqueOrThrow({ where: { id: eventId } });

  const ignore = async (reason: string) => {
    await systemPrisma.metaLeadEvent.update({ where: { id: ev.id }, data: { status: "IGNORED", lastError: reason, processedAt: now } });
    return "ignored" as const;
  };

  const page = await systemPrisma.metaPage.findUnique({ where: { pageId: ev.pageId } });
  if (!page || !page.centerId) return ignore("Sahifa CRM'ga ulanmagan");
  if (page.status === "DISCONNECTED" || !page.accessToken) return ignore("Sahifa uzilgan");
  if (!(await isCenterActive(page.centerId))) return ignore("Markaz to‘xtatilgan");

  try {
    const token = openSecret(page.accessToken);
    const lead = await fetchLead(ev.leadgenId, token, await ctxForPage(page));
    const formId = lead.form_id ?? ev.formId;
    const result = await ingestLead({
      centerId: page.centerId,
      channel: "meta",
      platform: platformName(lead.platform) ?? null,
      externalId: ev.leadgenId,
      answers: fieldAnswers(lead),
      pageId: page.pageId,
      pageName: page.name,
      formId,
      formName: await formName(page, formId, token),
      campaignId: lead.campaign_id,
      campaignName: lead.campaign_name,
      adsetId: lead.adset_id,
      adsetName: lead.adset_name,
      adId: lead.ad_id ?? ev.adId,
      adName: lead.ad_name,
      submittedAt: lead.created_time ? new Date(lead.created_time) : null,
    });
    await systemPrisma.$transaction([
      systemPrisma.metaLeadEvent.update({
        where: { id: ev.id },
        data: { status: "DONE", leadId: result.leadId, duplicate: result.status === "duplicate", lastError: null, processedAt: new Date(), centerId: page.centerId },
      }),
      systemPrisma.metaPage.update({
        where: { id: page.id },
        data: { lastLeadAt: new Date(), ...(page.status === "ERROR" ? { status: "ACTIVE" as const, lastError: null } : {}) },
      }),
    ]);
    return "done";
  } catch (e) {
    // Lid o‘chirilgan / 90 kundan eski — qayta urinish foydasiz
    if (e instanceof MetaApiError && e.code === 100 && /does not exist|Unsupported get request/i.test(e.message)) {
      return ignore(`Meta lidni bermadi: ${e.message}`.slice(0, 500));
    }
    await markPageError(page, e);
    const attempts = ev.attempts;
    await systemPrisma.metaLeadEvent.update({
      where: { id: ev.id },
      data: { status: "FAILED", lastError: metaErrorText(e).slice(0, 500), nextAttemptAt: new Date(Date.now() + backoff(attempts)) },
    });
    return "failed";
  }
}

/** Navbatdagi (yangi yoki qayta urinish vaqti kelgan) hodisalar. */
export async function processDueMetaEvents(limit = 25) {
  const due = await systemPrisma.metaLeadEvent.findMany({
    where: { status: { in: ["PENDING", "FAILED"] }, nextAttemptAt: { lte: new Date() }, attempts: { lt: MAX_ATTEMPTS } },
    orderBy: { receivedAt: "asc" },
    take: limit,
    select: { id: true },
  });
  let done = 0;
  for (const e of due) if ((await processMetaEvent(e.id)) === "done") done++;
  return done;
}

/** Sahifa formalaridan `since` dan keyingi lidlarni tortib olish (webhook o‘tkazib yuborganlarini). */
export async function syncMetaPage(page: MetaPage, opts: { since?: Date; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  if (!page.accessToken || page.status === "DISCONNECTED") return { found: 0, added: 0 };
  const token = openSecret(page.accessToken);
  const ctx = await ctxForPage(page);
  try {
    let forms = (page.forms as unknown as MetaForm[] | null) ?? [];
    if (!page.formsSyncedAt || now.getTime() - page.formsSyncedAt.getTime() > FORMS_EVERY_MS || !forms.length) {
      forms = await listLeadForms(page.pageId, token, ctx);
      await systemPrisma.metaPage.update({ where: { id: page.id }, data: { forms: forms as unknown as Prisma.InputJsonValue, formsSyncedAt: now } });
    }
    // Birinchi sinxron — ulangan vaqtdan (eski lidlar faqat "oxirgi N kun" tugmasi bilan olinadi)
    const since = opts.since ?? new Date((page.lastSyncAt ?? page.createdAt).getTime() - SYNC_OVERLAP_MS);
    let found = 0;
    let added = 0;
    for (const form of forms) {
      if (form.status && !["ACTIVE", "ARCHIVED"].includes(form.status)) continue;
      const leads = await listFormLeadIds(form.id, token, ctx, since);
      found += leads.length;
      for (const l of leads) {
        const id = await recordMetaLeadEvent({ leadgenId: l.id, pageId: page.pageId, formId: form.id, adId: l.ad_id, via: "sync" });
        if (id && (await processMetaEvent(id)) === "done") added++;
      }
    }
    await systemPrisma.metaPage.update({
      where: { id: page.id },
      data: { lastSyncAt: now, ...(page.status === "ERROR" ? { status: "ACTIVE" as const, lastError: null } : {}) },
    });
    return { found, added };
  } catch (e) {
    await markPageError(page, e);
    throw e;
  }
}

let lastSync = 0;

/** Har daqiqada (instrumentation → runReminders): navbatdagi hodisalar; har 5 daqiqada sahifalar sinxroni. */
export async function syncAllMeta(now = new Date()) {
  await processDueMetaEvents().catch((e) => console.error("Meta lidlar navbati xatosi:", e));
  if (now.getTime() - lastSync < SYNC_EVERY_MS) return;
  lastSync = now.getTime();
  const pages = await systemPrisma.metaPage.findMany({ where: { status: { in: ["ACTIVE", "ERROR"] }, accessToken: { not: "" } } });
  for (const page of pages) {
    // Token buzilgan sahifa soatiga bir marta tekshiriladi (balki qayta ishlay boshlagan)
    if (page.status === "ERROR" && page.lastErrorAt && now.getTime() - page.lastErrorAt.getTime() < ERROR_PAGE_RETRY_MS) continue;
    try {
      await syncMetaPage(page, { now });
    } catch (e) {
      console.error(`Meta sinxron xatosi (${page.name}):`, metaErrorText(e));
    }
  }
}
