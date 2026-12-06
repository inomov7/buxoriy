import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/**
 * Reklama kampaniyalari bo‘yicha lid sifati: nechta lid, nechtasi sifatli/sifatsiz, o‘quvchi va tushum.
 * Qaysi reklama "yaxshi" lid olib kelayotganini ko‘rish va sifatsiz sabablarni bilish uchun.
 */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const now = new Date();
  const sp = req.nextUrl.searchParams;
  const to = MONTH.test(sp.get("to") ?? "") ? sp.get("to")! : monthKey(now);
  const from = MONTH.test(sp.get("from") ?? "") ? sp.get("from")! : monthKey(new Date(now.getFullYear(), now.getMonth() - 2, 1));
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  // Meta reklama xarajati (Integratsiyalar → reklama hisobi ulangan bo‘lsa avtomatik)
  const lastDay = new Date(ty, tm, 0).getDate();
  const spendRows = await prisma.adSpend.groupBy({
    by: ["campaignId", "campaignName"],
    where: { date: { gte: `${from}-01`, lte: `${to}-${String(lastDay).padStart(2, "0")}` } },
    _sum: { spend: true, impressions: true, clicks: true },
  });

  const leads = await prisma.lead.findMany({
    where: { createdAt: { gte: new Date(fy, fm - 1, 1), lt: new Date(ty, tm, 1) }, adInfo: { isNot: null } },
    select: {
      quality: true,
      qualityReason: true,
      student: { select: { id: true } },
      adInfo: { select: { campaignId: true, campaignName: true, formName: true, platform: true, channel: true } },
    },
  });
  const studentIds = leads.flatMap((l) => (l.student ? [l.student.id] : []));
  const paid = studentIds.length
    ? await prisma.payment.groupBy({ by: ["studentId"], where: { studentId: { in: studentIds }, status: { in: ["SUCCESS", "PARTIAL"] } }, _sum: { amount: true } })
    : [];
  const revenueOf = new Map(paid.map((p) => [p.studentId, p._sum.amount ?? 0]));

  type Agg = { name: string; platforms: Set<string>; leads: number; qualified: number; unqualified: number; converted: number; revenue: number; reasons: Map<string, number>; spend: number; impressions: number; clicks: number };
  const by = new Map<string, Agg>();
  const blank = (name: string): Agg => ({ name, platforms: new Set(), leads: 0, qualified: 0, unqualified: 0, converted: 0, revenue: 0, reasons: new Map(), spend: 0, impressions: 0, clicks: 0 });
  for (const l of leads) {
    const ad = l.adInfo!;
    // Kampaniyasiz sayt arizasi reklama hisobotiga kirmaydi (u "Manbalar" jadvalida "Sayt" bo‘lib ko‘rinadi)
    if (ad.channel === "website" && !ad.campaignName && !ad.formName) continue;
    const name = ad.campaignName || ad.formName || (ad.channel === "webhook" ? "Webhook (kampaniya ko‘rsatilmagan)" : "Nomsiz kampaniya");
    const key = ad.campaignId || name;
    const a = by.get(key) ?? blank(name);
    a.leads++;
    if (ad.platform) a.platforms.add(ad.platform);
    if (l.quality === "QUALIFIED") a.qualified++;
    if (l.quality === "UNQUALIFIED") {
      a.unqualified++;
      if (l.qualityReason) a.reasons.set(l.qualityReason, (a.reasons.get(l.qualityReason) ?? 0) + 1);
    }
    if (l.student) {
      a.converted++;
      a.revenue += revenueOf.get(l.student.id) ?? 0;
    }
    by.set(key, a);
  }

  // Xarajatni kampaniya ID (yoki nomi) bo‘yicha qo‘shamiz; lid kelmagan kampaniyalar ham ko‘rinadi
  for (const s of spendRows) {
    const key = by.has(s.campaignId) ? s.campaignId : [...by.entries()].find(([, a]) => a.name === s.campaignName)?.[0] ?? s.campaignId;
    const a = by.get(key) ?? blank(s.campaignName);
    a.spend += s._sum.spend ?? 0;
    a.impressions += s._sum.impressions ?? 0;
    a.clicks += s._sum.clicks ?? 0;
    by.set(key, a);
  }

  const rows = [...by.values()]
    .map((a) => {
      const rated = a.qualified + a.unqualified;
      return {
        name: a.name,
        platforms: [...a.platforms],
        leads: a.leads,
        qualified: a.qualified,
        unqualified: a.unqualified,
        unrated: a.leads - rated,
        qualityRate: rated ? Math.round((a.qualified / rated) * 100) : null,
        converted: a.converted,
        revenue: a.revenue,
        spend: a.spend,
        impressions: a.impressions,
        clicks: a.clicks,
        cpl: a.spend && a.leads ? Math.round(a.spend / a.leads) : null,
        costPerQualified: a.spend && a.qualified ? Math.round(a.spend / a.qualified) : null,
        cac: a.spend && a.converted ? Math.round(a.spend / a.converted) : null,
        roi: a.spend ? Math.round(((a.revenue - a.spend) / a.spend) * 100) : null,
        topReasons: [...a.reasons.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([reason, count]) => ({ reason, count })),
      };
    })
    .sort((x, y) => y.spend - x.spend || y.leads - x.leads);
  return NextResponse.json({ from, to, rows });
}
