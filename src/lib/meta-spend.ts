import { systemPrisma } from "@/lib/db";
import { fetchCampaignInsights, metaErrorText } from "@/lib/meta";
import { openSecret } from "@/lib/secret-box";

/**
 * Meta reklama xarajatini avtomatik olish (Marketing API → AdSpend): kun × kampaniya × platforma.
 * Hisob valyutasi so‘m bo‘lmasa (masalan USD) — sozlamadagi kurs bilan so‘mga aylantiriladi.
 * Shunda "Kampaniyalar" jadvalida 1 lid / 1 sifatli lid / 1 o‘quvchi narxi va ROI avtomatik chiqadi.
 */
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });

function platformOf(raw?: string) {
  const p = (raw ?? "").toLowerCase();
  if (p.includes("instagram")) return "instagram";
  if (p.includes("facebook") || p.includes("messenger")) return "facebook";
  return "other";
}

export async function syncAdSpend(centerId: string, days: number): Promise<number> {
  const ms = await systemPrisma.metaSettings.findUnique({ where: { centerId } });
  if (!ms?.adAccountId || !ms.adsToken) return 0;
  const now = new Date();
  const since = ymd(new Date(now.getTime() - (days - 1) * 86_400_000));
  const until = ymd(now);
  try {
    const rows = await fetchCampaignInsights(ms.adAccountId, openSecret(ms.adsToken), since, until, { version: ms.graphVersion ?? undefined });
    const currency = rows.find((r) => r.account_currency)?.account_currency ?? "UZS";
    const rate = currency === "UZS" ? 1 : ms.currencyRate;
    // Bir kampaniya-kun-platforma bir nechta qator bo‘lib kelishi mumkin — yig‘amiz
    const agg = new Map<string, { date: string; campaignId: string; campaignName: string; platform: string; raw: number; impressions: number; clicks: number }>();
    for (const r of rows) {
      if (!r.campaign_id) continue;
      const platform = platformOf(r.publisher_platform);
      const key = `${r.date_start}|${r.campaign_id}|${platform}`;
      const a = agg.get(key) ?? { date: r.date_start, campaignId: r.campaign_id, campaignName: r.campaign_name ?? r.campaign_id, platform, raw: 0, impressions: 0, clicks: 0 };
      a.raw += Number(r.spend ?? 0) || 0;
      a.impressions += Number(r.impressions ?? 0) || 0;
      a.clicks += Number(r.clicks ?? 0) || 0;
      agg.set(key, a);
    }
    for (const a of agg.values()) {
      const spend = rate ? Math.round(a.raw * rate) : 0;
      await systemPrisma.adSpend.upsert({
        where: { centerId_date_campaignId_platform: { centerId, date: a.date, campaignId: a.campaignId, platform: a.platform } },
        create: { centerId, date: a.date, campaignId: a.campaignId, campaignName: a.campaignName.slice(0, 200), platform: a.platform, spend, spendRaw: a.raw, currency, impressions: a.impressions, clicks: a.clicks },
        update: { campaignName: a.campaignName.slice(0, 200), spend, spendRaw: a.raw, currency, impressions: a.impressions, clicks: a.clicks },
      });
    }
    const warn = rate ? null : `Reklama hisobi ${currency} da — so‘mga aylantirish uchun valyuta kursini kiriting`;
    await systemPrisma.metaSettings.update({
      where: { id: ms.id },
      data: { spendSyncedAt: new Date(), spendError: warn, spendErrorAt: warn ? new Date() : null },
    });
    return agg.size;
  } catch (e) {
    await systemPrisma.metaSettings.update({ where: { id: ms.id }, data: { spendError: metaErrorText(e).slice(0, 500), spendErrorAt: new Date() } });
    throw e;
  }
}

let lastRun = 0;

/** Cron: har 3 soatda oxirgi 3 kun (Meta xarajatni bir necha kun aniqlashtirib boradi). */
export async function syncAllAdSpend(now = new Date()) {
  if (now.getTime() - lastRun < 3 * 60 * 60_000) return;
  lastRun = now.getTime();
  const list = await systemPrisma.metaSettings.findMany({ where: { adAccountId: { not: null }, adsToken: { not: null } }, select: { centerId: true } });
  for (const { centerId } of list) {
    if (centerId) await syncAdSpend(centerId, 3).catch((e) => console.error("Meta xarajat sinxroni xatosi:", metaErrorText(e)));
  }
}
