import { NextRequest, NextResponse } from "next/server";
import type { LeadSource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

const SOURCES: LeadSource[] = ["INSTAGRAM", "FACEBOOK", "TIKTOK", "TELEGRAM", "PHONE", "WEBSITE", "ADVERTISEMENT", "REFERRAL", "OTHER"];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Marketing hisoboti: manba bo‘yicha xarajat, lidlar, o‘quvchiga aylanganlar, ulardan tushum, CPL va CAC.
 * ?from=YYYY-MM&to=YYYY-MM (standart — oxirgi 3 oy). Tushum — shu davrda kelgan lidlardan bo‘lgan o‘quvchilarning barcha to‘lovlari.
 */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const now = new Date();
  const sp = req.nextUrl.searchParams;
  const to = MONTH.test(sp.get("to") ?? "") ? sp.get("to")! : monthKey(now);
  const from = MONTH.test(sp.get("from") ?? "") ? sp.get("from")! : monthKey(new Date(now.getFullYear(), now.getMonth() - 2, 1));
  if (from > to) return NextResponse.json({ error: "Davr noto‘g‘ri" }, { status: 400 });
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  const start = new Date(fy, fm - 1, 1);
  const end = new Date(ty, tm, 1);

  const lastDay = new Date(ty, tm, 0).getDate();
  const [spend, leads, metaSpend] = await Promise.all([
    prisma.marketingSpend.findMany({ where: { month: { gte: from, lte: to } }, orderBy: [{ month: "desc" }, { source: "asc" }] }),
    prisma.lead.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { source: true, quality: true, student: { select: { id: true } } } }),
    prisma.adSpend.findMany({ where: { date: { gte: `${from}-01`, lte: `${to}-${String(lastDay).padStart(2, "0")}` } }, select: { date: true, platform: true, spend: true } }),
  ]);
  // Meta xarajati: qo‘lda kiritilmagan oy/manba uchun avtomatik (Instagram/Facebook)
  const manual = new Set(spend.map((s) => `${s.month}|${s.source}`));
  const autoBySource = new Map<string, number>();
  for (const m of metaSpend) {
    const source = m.platform === "instagram" ? "INSTAGRAM" : m.platform === "facebook" ? "FACEBOOK" : "ADVERTISEMENT";
    if (manual.has(`${m.date.slice(0, 7)}|${source}`)) continue;
    autoBySource.set(source, (autoBySource.get(source) ?? 0) + m.spend);
  }
  const studentIds = leads.flatMap((l) => (l.student ? [l.student.id] : []));
  const paid = studentIds.length
    ? await prisma.payment.groupBy({ by: ["studentId"], where: { studentId: { in: studentIds }, status: { in: ["SUCCESS", "PARTIAL"] } }, _sum: { amount: true } })
    : [];
  const revenueByStudent = new Map(paid.map((p) => [p.studentId, p._sum.amount ?? 0]));

  const rows = SOURCES.map((source) => {
    const ls = leads.filter((l) => l.source === source);
    const converted = ls.filter((l) => l.student);
    const auto = autoBySource.get(source) ?? 0;
    const cost = spend.filter((s) => s.source === source).reduce((a, s) => a + s.amount, 0) + auto;
    const revenue = converted.reduce((a, l) => a + (revenueByStudent.get(l.student!.id) ?? 0), 0);
    return {
      source,
      spend: cost,
      autoSpend: auto,
      leads: ls.length,
      qualified: ls.filter((l) => l.quality === "QUALIFIED").length,
      unqualified: ls.filter((l) => l.quality === "UNQUALIFIED").length,
      converted: converted.length,
      conversion: ls.length ? Math.round((converted.length / ls.length) * 1000) / 10 : 0,
      revenue,
      cpl: ls.length && cost ? Math.round(cost / ls.length) : null,
      cac: converted.length && cost ? Math.round(cost / converted.length) : null,
      roi: cost ? Math.round(((revenue - cost) / cost) * 100) : null,
    };
  }).filter((r) => r.spend || r.leads);

  const total = rows.reduce(
    (a, r) => ({ spend: a.spend + r.spend, leads: a.leads + r.leads, converted: a.converted + r.converted, revenue: a.revenue + r.revenue }),
    { spend: 0, leads: 0, converted: 0, revenue: 0 }
  );
  return NextResponse.json({ from, to, rows, total, spend });
}

/** Oylik xarajat: { month: "YYYY-MM", source, amount, note? } — amount 0 bo‘lsa o‘chiriladi. */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const month = String(body.month ?? "");
  const source = body.source as LeadSource;
  const amount = Math.round(Number(body.amount));
  if (!MONTH.test(month) || !SOURCES.includes(source) || !Number.isFinite(amount) || amount < 0 || amount > 10_000_000_000) {
    return NextResponse.json({ error: "Oy, manba va summani to‘g‘ri kiriting" }, { status: 400 });
  }
  const centerId = session!.centerId!;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) || null : null;
  if (amount === 0) {
    await prisma.marketingSpend.deleteMany({ where: { month, source } });
  } else {
    await prisma.marketingSpend.upsert({
      where: { centerId_month_source: { centerId, month, source } },
      create: { centerId, month, source, amount, note },
      update: { amount, note },
    });
  }
  await audit(session!.userId, "MARKETING_SPEND", "MarketingSpend", `${month}:${source}`, { newValue: { amount } });
  return NextResponse.json({ ok: true });
}
