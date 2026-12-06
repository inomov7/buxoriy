import { after, NextRequest, NextResponse } from "next/server";
import { prisma, systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { currentCenterId } from "@/lib/tenant";
import { GRAPH_VERSION, listLeadForms, metaErrorText, pageTokenFromUserToken, publicBaseUrl, subscribePageToLeads, whoAmI } from "@/lib/meta";
import { syncMetaPage } from "@/lib/meta-leads";
import { sealSecret } from "@/lib/secret-box";
import { ctxForCenter, getMetaSettings, resolveMetaApp } from "@/lib/meta-settings";

/** Instagram/Facebook lidlari: ulangan sahifalar, ularning holati va oxirgi hodisalar. */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const base = publicBaseUrl(req.nextUrl.origin);
  const [app, ms] = await Promise.all([resolveMetaApp(centerId), getMetaSettings(centerId)]);
  const now = Date.now();
  const [pages, last24h, last7d, pending, failed, events] = await Promise.all([
    prisma.metaPage.findMany({ where: { status: { not: "DISCONNECTED" } }, orderBy: { createdAt: "asc" } }),
    prisma.leadAdInfo.count({ where: { channel: "meta", createdAt: { gte: new Date(now - 86_400_000) } } }),
    prisma.leadAdInfo.count({ where: { channel: "meta", createdAt: { gte: new Date(now - 7 * 86_400_000) } } }),
    prisma.metaLeadEvent.count({ where: { status: "PENDING" } }),
    prisma.metaLeadEvent.count({ where: { status: "FAILED" } }),
    prisma.metaLeadEvent.findMany({ orderBy: { receivedAt: "desc" }, take: 15 }),
  ]);
  return NextResponse.json({
    app: {
      configured: Boolean(app),
      source: app?.source ?? null,
      verifyTokenSet: app?.source === "center" ? true : Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN?.trim()),
      webhookUrl: app?.source === "center" ? `${base}/api/v1/meta/webhook/${ms.webhookToken}` : `${base}/api/v1/meta/webhook`,
      redirectUri: `${base}/api/v1/meta/oauth/callback`,
      graphVersion: ms.graphVersion ?? GRAPH_VERSION,
    },
    stats: { last24h, last7d, pending, failed },
    pages: pages.map((p) => ({
      id: p.id,
      pageId: p.pageId,
      name: p.name,
      status: p.status,
      subscribed: p.subscribed,
      messaging: p.messaging,
      igUsername: p.igUsername,
      connectedVia: p.connectedVia,
      lastLeadAt: p.lastLeadAt,
      lastSyncAt: p.lastSyncAt,
      lastError: p.lastError,
      lastErrorAt: p.lastErrorAt,
      forms: ((p.forms as { id: string; name: string; status?: string }[] | null) ?? []).map((f) => ({ id: f.id, name: f.name, status: f.status ?? null })),
      createdAt: p.createdAt,
    })),
    events: events.map((e) => ({
      id: e.id,
      leadgenId: e.leadgenId,
      via: e.via,
      status: e.status,
      attempts: e.attempts,
      duplicate: e.duplicate,
      lastError: e.lastError,
      leadId: e.leadId,
      receivedAt: e.receivedAt,
      nextAttemptAt: e.status === "FAILED" ? e.nextAttemptAt : null,
    })),
  });
}

/**
 * Qo‘lda ulash (Facebook ilovasi sozlanmagan bo‘lsa ham ishlaydi): { accessToken, pageId? }.
 * Sahifa tokeni yoki (pageId bilan) foydalanuvchi tokeni qabul qilinadi; lidlar har 5 daqiqada tortib olinadi.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const token = typeof body?.accessToken === "string" ? body.accessToken.trim() : "";
  const wantedPage = typeof body?.pageId === "string" ? body.pageId.trim() : "";
  if (token.length < 20 || token.length > 2000 || /\s/.test(token)) return NextResponse.json({ error: "Tokenni to‘liq nusxalab qo‘ying" }, { status: 400 });
  if (wantedPage && !/^\d{5,25}$/.test(wantedPage)) return NextResponse.json({ error: "Sahifa ID faqat raqamlardan iborat" }, { status: 400 });

  let pageId: string;
  let pageName: string;
  let pageToken = token;
  const ctx = await ctxForCenter(centerId);
  try {
    if (wantedPage) {
      // Foydalanuvchi tokeni berilgan bo‘lsa — undan sahifa tokeni olinadi
      const p = await pageTokenFromUserToken(wantedPage, token, ctx);
      pageId = p.id;
      pageName = p.name;
      if (p.access_token) pageToken = p.access_token;
    } else {
      const me = await whoAmI(token, ctx);
      pageId = me.id;
      pageName = me.name;
    }
    // Token haqiqatan shu sahifaning lid formalarini o‘qiy oladimi
    await listLeadForms(pageId, pageToken, ctx);
  } catch (e) {
    return NextResponse.json({ error: `Token tekshiruvdan o‘tmadi: ${metaErrorText(e)}. Sahifa tokeni va leads_retrieval ruxsati kerak.` }, { status: 400 });
  }

  const existing = await systemPrisma.metaPage.findUnique({ where: { pageId }, select: { id: true, centerId: true, status: true, messaging: true } });
  if (existing && existing.centerId !== centerId && existing.status !== "DISCONNECTED") {
    return NextResponse.json({ error: "Bu sahifa boshqa o‘quv markaziga ulangan" }, { status: 409 });
  }
  let subscribed = false;
  let lastError: string | null = null;
  // Avval Direct yoqilgan bo‘lsa — xabarlar obunasi ham saqlanadi (yangi tokenda ruxsat bo‘lmasa — faqat lidlar)
  let messaging = Boolean(existing?.messaging && existing.centerId === centerId);
  if (messaging) {
    try {
      await subscribePageToLeads(pageId, pageToken, ctx, true);
      subscribed = true;
    } catch {
      messaging = false;
    }
  }
  if (!subscribed) {
    try {
      await subscribePageToLeads(pageId, pageToken, ctx);
      subscribed = true;
    } catch (e) {
      lastError = `Webhook obunasi bo‘lmadi (lidlar har 5 daqiqada tortib olinadi): ${metaErrorText(e)}`.slice(0, 500);
    }
  }
  const data = {
    centerId,
    name: pageName.slice(0, 200),
    accessToken: sealSecret(pageToken),
    connectedVia: "manual",
    connectedById: session.userId,
    status: "ACTIVE" as const,
    subscribed,
    messaging,
    ...(messaging ? {} : { igAccountId: null, igUsername: null }),
    lastError,
    lastErrorAt: lastError ? new Date() : null,
  };
  const row = existing
    ? await systemPrisma.metaPage.update({ where: { id: existing.id }, data })
    : await systemPrisma.metaPage.create({ data: { ...data, pageId } });
  await audit(session.userId, "META_CONNECT", "MetaPage", row.id, { newValue: { pageId, name: pageName, via: "manual", subscribed } });
  after(async () => {
    const page = await systemPrisma.metaPage.findUnique({ where: { id: row.id } });
    if (page) await syncMetaPage(page).catch(() => 0);
  });
  return NextResponse.json({ ok: true, id: row.id, name: pageName, subscribed, warning: lastError }, { status: 201 });
}
