import type { MetaAudience, MetaSettings } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import {
  audienceInfo,
  createCustomAudience,
  createLookalikeAudience,
  deleteAudience,
  hashPhoneForMeta,
  MetaApiError,
  metaErrorText,
  replaceAudienceUsers,
} from "@/lib/meta";
import { normalizePhone } from "@/lib/lead-intake";
import { openSecret } from "@/lib/secret-box";

/**
 * CRM ro‘yxatlarini Meta reklama hisobiga auditoriya sifatida yuklash (Custom Audiences):
 *  - students    — hozirgi o‘quvchilar va ota-onalari → reklamadan ISTISNO (ularga pul sarflanmaydi)
 *  - paid        — kamida bir marta to‘lov qilganlar → O‘XSHASH auditoriya (lookalike) manbai
 *  - unqualified — oxirgi 180 kundagi sifatsiz lidlar → ISTISNO
 * Telefonlar SHA-256 bilan shifrlanib yuboriladi (Meta ochiq raqamni ko‘rmaydi). Har kuni avtomatik yangilanadi.
 * Token reklama hisobida `ads_management` ruxsatiga ega bo‘lishi kerak (System User tokeni tavsiya etiladi).
 */

export const AUDIENCE_KINDS = {
  students: { name: "CRM: hozirgi o‘quvchilar", description: "Faol guruhdagi o‘quvchilar va ota-onalari — reklamadan istisno qiling", use: "Istisno" },
  paid: { name: "CRM: to‘lov qilganlar", description: "Kamida bir marta to‘lov qilgan o‘quvchilar — o‘xshash auditoriya manbai", use: "O‘xshash auditoriya manbai" },
  unqualified: { name: "CRM: sifatsiz lidlar (180 kun)", description: "Operator sifatsiz deb belgilagan lidlar — reklamadan istisno qiling", use: "Istisno" },
} as const;
export type AudienceKind = keyof typeof AUDIENCE_KINDS;
export const isAudienceKind = (k: unknown): k is AudienceKind => typeof k === "string" && k in AUDIENCE_KINDS;

const SYNC_EVERY_MS = 24 * 3_600_000;
const PAID = ["SUCCESS", "PARTIAL"] as const;

export class AudienceError extends Error {}

function tosHint(e: unknown, adAccountId: string) {
  const text = metaErrorText(e);
  if (e instanceof MetaApiError && /terms|tos|shartlar/i.test(e.message)) {
    return `${text}. Avval Custom Audiences shartlarini qabul qiling: https://business.facebook.com/ads/manage/customaudiences/tos/?act=${adAccountId.replace(/^act_/, "")}`;
  }
  if (e instanceof MetaApiError && e.isPermissionError) return `${text}. Tokenda ads_management ruxsati bo‘lishi kerak.`;
  return text;
}

async function adsCreds(centerId: string): Promise<{ ms: MetaSettings; token: string }> {
  const ms = await systemPrisma.metaSettings.findUnique({ where: { centerId } });
  if (!ms?.adAccountId || !ms.adsToken) throw new AudienceError("Avval reklama hisobi va tokenini kiriting (Sozlamalar → API havolalari va kalitlar)");
  try {
    return { ms, token: openSecret(ms.adsToken) };
  } catch {
    throw new AudienceError("Reklama tokenini ochib bo‘lmadi — qaytadan kiriting");
  }
}

/** Ro‘yxatdagi telefonlar (normallashtirilgan, takrorsiz). */
export async function audiencePhones(centerId: string, kind: AudienceKind): Promise<string[]> {
  let raw: (string | null | undefined)[] = [];
  if (kind === "students") {
    const st = await systemPrisma.student.findMany({
      where: { user: { centerId, isActive: true }, groupStudents: { some: { isActive: true } } },
      select: { parentPhone: true, user: { select: { phone: true } } },
    });
    raw = st.flatMap((s) => [s.user.phone, s.parentPhone]);
  } else if (kind === "paid") {
    const st = await systemPrisma.student.findMany({
      where: { user: { centerId }, payments: { some: { status: { in: [...PAID] } } } },
      select: { parentPhone: true, user: { select: { phone: true } } },
    });
    raw = st.flatMap((s) => [s.user.phone, s.parentPhone]);
  } else {
    const leads = await systemPrisma.lead.findMany({
      where: { centerId, quality: "UNQUALIFIED", createdAt: { gte: new Date(Date.now() - 180 * 86_400_000) } },
      select: { phone: true },
    });
    raw = leads.map((l) => l.phone);
  }
  const out = new Set<string>();
  for (const r of raw) {
    const p = normalizePhone(r);
    if (p.replace(/\D/g, "").length >= 11) out.add(p);
  }
  return [...out];
}

/** Bitta auditoriyani yangilash (a'zolari to‘liq almashtiriladi). */
export async function syncAudience(row: MetaAudience) {
  if (!row.centerId || !isAudienceKind(row.kind)) return row;
  const { ms, token } = await adsCreds(row.centerId);
  const ctx = { version: ms.graphVersion ?? undefined };
  try {
    const phones = await audiencePhones(row.centerId, row.kind);
    if (phones.length) await replaceAudienceUsers(row.audienceId, token, phones.map(hashPhoneForMeta), ctx);
    const info = await audienceInfo(row.audienceId, token, ctx).catch(() => null);
    return await systemPrisma.metaAudience.update({
      where: { id: row.id },
      data: {
        uploaded: phones.length,
        approxCount: info?.approximate_count_lower_bound ?? null,
        lastSyncAt: new Date(),
        lastError: phones.length ? null : "Ro‘yxat bo‘sh — yuklanadigan raqam yo‘q",
        lastErrorAt: phones.length ? null : new Date(),
      },
    });
  } catch (e) {
    await systemPrisma.metaAudience.update({ where: { id: row.id }, data: { lastError: tosHint(e, ms.adAccountId!).slice(0, 500), lastErrorAt: new Date(), lastSyncAt: new Date() } });
    throw e;
  }
}

/** Auditoriyani yaratish (yo‘q bo‘lsa) va darhol yuklash. */
export async function enableAudience(centerId: string, kind: AudienceKind) {
  const existing = await systemPrisma.metaAudience.findUnique({ where: { centerId_kind: { centerId, kind } } });
  if (existing) return syncAudience(existing);
  const { ms, token } = await adsCreds(centerId);
  const meta = AUDIENCE_KINDS[kind];
  let id: string;
  try {
    id = (await createCustomAudience(ms.adAccountId!, token, meta.name, meta.description, { version: ms.graphVersion ?? undefined })).id;
  } catch (e) {
    throw new AudienceError(tosHint(e, ms.adAccountId!));
  }
  const row = await systemPrisma.metaAudience.create({ data: { centerId, kind, audienceId: id, name: meta.name } });
  return syncAudience(row).catch(async () => systemPrisma.metaAudience.findUniqueOrThrow({ where: { id: row.id } }));
}

/** "To‘lov qilganlar" asosida o‘xshash auditoriya (masalan O‘zbekiston, 1%). */
export async function createLookalike(centerId: string, country: string, ratio: number) {
  if (!/^[A-Z]{2}$/.test(country)) throw new AudienceError("Mamlakat kodi noto‘g‘ri (masalan UZ)");
  if (!(ratio >= 0.01 && ratio <= 0.1)) throw new AudienceError("O‘xshashlik 1% dan 10% gacha");
  const source = await systemPrisma.metaAudience.findUnique({ where: { centerId_kind: { centerId, kind: "paid" } } });
  if (!source) throw new AudienceError("Avval «To‘lov qilganlar» auditoriyasini yarating");
  if ((source.uploaded ?? 0) < 100) throw new AudienceError("O‘xshash auditoriya uchun manbada kamida 100 kishi bo‘lishi kerak");
  const { ms, token } = await adsCreds(centerId);
  const name = `CRM: to‘lov qilganlarga o‘xshash ${Math.round(ratio * 100)}% (${country})`;
  let id: string;
  try {
    id = (await createLookalikeAudience(ms.adAccountId!, token, name, source.audienceId, country, ratio, { version: ms.graphVersion ?? undefined })).id;
  } catch (e) {
    throw new AudienceError(tosHint(e, ms.adAccountId!));
  }
  const data = { audienceId: id, name, ratio, country, lastSyncAt: new Date(), lastError: null, lastErrorAt: null };
  return systemPrisma.metaAudience.upsert({
    where: { centerId_kind: { centerId, kind: "lookalike" } },
    create: { centerId, kind: "lookalike", ...data },
    update: data,
  });
}

/** CRM'dan va (ixtiyoriy) reklama hisobidan o‘chirish. */
export async function removeAudience(centerId: string, kind: string, inMeta: boolean) {
  const row = await systemPrisma.metaAudience.findUnique({ where: { centerId_kind: { centerId, kind } } });
  if (!row) return;
  if (inMeta) {
    const { ms, token } = await adsCreds(centerId);
    await deleteAudience(row.audienceId, token, { version: ms.graphVersion ?? undefined }).catch((e) => {
      // Reklama hisobida allaqachon o‘chirilgan bo‘lsa — davom etamiz
      if (!(e instanceof MetaApiError) || e.status >= 500 || e.isTokenError) throw new AudienceError(metaErrorText(e));
    });
  }
  await systemPrisma.metaAudience.delete({ where: { id: row.id } });
}

let lastRun = 0;

/** Cron: auditoriyalar kuniga bir marta yangilanadi (tekshiruv — har 30 daqiqada). */
export async function syncAllAudiences(now = new Date()) {
  if (now.getTime() - lastRun < 30 * 60_000) return 0;
  lastRun = now.getTime();
  const due = await systemPrisma.metaAudience.findMany({
    where: { kind: { in: Object.keys(AUDIENCE_KINDS) }, OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(now.getTime() - SYNC_EVERY_MS) } }] },
    take: 50,
  });
  let n = 0;
  for (const row of due) {
    try {
      await syncAudience(row);
      n++;
    } catch (e) {
      console.error("Meta auditoriya xatosi:", metaErrorText(e));
    }
  }
  return n;
}
