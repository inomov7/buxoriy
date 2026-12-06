import { randomBytes } from "crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { currentCenterId } from "@/lib/tenant";
import { adAccountInfo, GRAPH_VERSION, isGraphVersion, metaAppConfig, metaErrorText, normalizeAdAccount, publicBaseUrl, validateAppCredentials } from "@/lib/meta";
import { getMetaSettings } from "@/lib/meta-settings";
import { syncAdSpend } from "@/lib/meta-spend";
import { openSecret, sealSecret } from "@/lib/secret-box";

const mask = (v: string | null | undefined) => (v ? `${v.slice(0, 4)}••••${v.slice(-4)}` : null);

async function state(req: NextRequest, centerId: string) {
  const base = publicBaseUrl(req.nextUrl.origin);
  const [ms, cs, capi] = await Promise.all([
    getMetaSettings(centerId),
    getCenterSettings(centerId),
    systemPrisma.metaConversionConfig.findUnique({ where: { centerId } }),
  ]);
  const leadToken = cs.leadWebhookToken ?? null;
  return {
    links: {
      // Markaz o‘z ilovasini kiritsa — uning webhook manzili; aks holda platforma manzili
      metaWebhook: ms.appId ? `${base}/api/v1/meta/webhook/${ms.webhookToken}` : `${base}/api/v1/meta/webhook`,
      metaWebhookCenter: `${base}/api/v1/meta/webhook/${ms.webhookToken}`,
      oauthRedirect: `${base}/api/v1/meta/oauth/callback`,
      inboundWebhook: leadToken ? `${base}/api/v1/leads/inbound/${leadToken}` : null,
      qualityApi: leadToken ? `${base}/api/v1/leads/quality/${leadToken}` : null,
      tiktokWebhook: cs.tiktokWebhookToken ? `${base}/api/v1/leads/tiktok/${cs.tiktokWebhookToken}` : null,
      health: `${base}/api/v1/health`,
    },
    meta: {
      appId: ms.appId,
      appSecret: ms.appSecret ? "••••••••" : null,
      verifyToken: ms.verifyToken,
      graphVersion: ms.graphVersion,
      defaultGraphVersion: GRAPH_VERSION,
      platformApp: Boolean(metaAppConfig()),
      adAccountId: ms.adAccountId,
      adsToken: ms.adsToken ? (() => { try { return mask(openSecret(ms.adsToken!)); } catch { return "••••"; } })() : null,
      currencyRate: ms.currencyRate,
      spendSyncedAt: ms.spendSyncedAt,
      spendError: ms.spendError,
      spendErrorAt: ms.spendErrorAt,
    },
    capi: capi ? { datasetId: capi.datasetId, enabled: capi.enabled, testEventCode: capi.testEventCode } : null,
  };
}

/** Sozlamalar → API havolalari va kalitlar: barcha manzillar va Meta kalitlari (sirlar ko‘rsatilmaydi). */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  return NextResponse.json(await state(req, centerId));
}

/**
 * Meta kalitlarini saqlash: { appId?, appSecret?, graphVersion?, adAccountId?, adsToken?, currencyRate?, clear?: ["app"|"ads"] }.
 * Ilova kalitlari va reklama hisobi Meta'da tekshiriladi.
 */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
  const ms = await getMetaSettings(centerId);
  const clear: string[] = Array.isArray(body.clear) ? body.clear : [];
  const data: Record<string, unknown> = {};

  if (body.graphVersion !== undefined) {
    const v = typeof body.graphVersion === "string" ? body.graphVersion.trim() : "";
    if (v && !isGraphVersion(v)) return NextResponse.json({ error: "Graph versiyasi v24.0 ko‘rinishida bo‘lishi kerak" }, { status: 400 });
    data.graphVersion = v || null;
  }
  const version = (data.graphVersion as string | null | undefined) ?? ms.graphVersion ?? undefined;

  if (clear.includes("app")) {
    data.appId = null;
    data.appSecret = null;
  } else if (body.appId !== undefined || body.appSecret !== undefined) {
    const appId = typeof body.appId === "string" ? body.appId.trim() : ms.appId ?? "";
    const secretIn = typeof body.appSecret === "string" ? body.appSecret.trim() : "";
    if (!/^\d{5,25}$/.test(appId)) return NextResponse.json({ error: "App ID faqat raqamlardan iborat" }, { status: 400 });
    if (secretIn && !/^[a-f0-9]{32}$/i.test(secretIn)) return NextResponse.json({ error: "App Secret 32 belgili (0-9, a-f)" }, { status: 400 });
    const secret = secretIn || (ms.appSecret ? openSecret(ms.appSecret) : "");
    if (!secret) return NextResponse.json({ error: "App Secret kiriting" }, { status: 400 });
    try {
      await validateAppCredentials(appId, secret, { version });
    } catch (e) {
      return NextResponse.json({ error: `App ID / Secret Facebook tekshiruvidan o‘tmadi: ${metaErrorText(e)}` }, { status: 400 });
    }
    data.appId = appId;
    if (secretIn) data.appSecret = sealSecret(secretIn);
  }

  let adsChanged = false;
  if (clear.includes("ads")) {
    data.adAccountId = null;
    data.adsToken = null;
  } else if (body.adAccountId !== undefined || body.adsToken !== undefined) {
    const acc = normalizeAdAccount(typeof body.adAccountId === "string" ? body.adAccountId : ms.adAccountId ?? "");
    const tokenIn = typeof body.adsToken === "string" ? body.adsToken.trim() : "";
    if (!acc) return NextResponse.json({ error: "Reklama hisobi ID: act_123… yoki faqat raqamlar" }, { status: 400 });
    if (tokenIn && (tokenIn.length < 20 || /\s/.test(tokenIn))) return NextResponse.json({ error: "Reklama tokenini to‘liq nusxalab qo‘ying" }, { status: 400 });
    const token = tokenIn || (ms.adsToken ? openSecret(ms.adsToken) : "");
    if (!token) return NextResponse.json({ error: "ads_read ruxsatli token kiriting" }, { status: 400 });
    try {
      await adAccountInfo(acc, token, { version });
    } catch (e) {
      return NextResponse.json({ error: `Reklama hisobi tekshiruvdan o‘tmadi: ${metaErrorText(e)}` }, { status: 400 });
    }
    data.adAccountId = acc;
    if (tokenIn) data.adsToken = sealSecret(tokenIn);
    data.spendError = null;
    data.spendErrorAt = null;
    adsChanged = true;
  }

  if (body.currencyRate !== undefined) {
    const r = body.currencyRate === null || body.currencyRate === "" ? null : Math.round(Number(body.currencyRate));
    if (r !== null && (!Number.isFinite(r) || r < 1 || r > 1_000_000)) return NextResponse.json({ error: "Kurs 1 – 1 000 000 so‘m" }, { status: 400 });
    data.currencyRate = r;
  }

  await systemPrisma.metaSettings.update({ where: { id: ms.id }, data });
  await audit(session.userId, "META_KEYS_UPDATE", "MetaSettings", centerId, {
    newValue: { fields: Object.keys(data).filter((k) => !["appSecret", "adsToken"].includes(k)), secretChanged: "appSecret" in data, adsTokenChanged: "adsToken" in data, clear },
  });
  // Reklama hisobi ulandi — oxirgi 30 kun xarajati fonda olinadi
  if (adsChanged) after(() => syncAdSpend(centerId, 30).catch(() => 0));
  return NextResponse.json(await state(req, centerId));
}

/** { action: "rotate", target: "verifyToken" | "webhookToken" | "leadToken" } yoki { action: "syncSpend" }. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const ms = await getMetaSettings(centerId);
  if (body?.action === "rotate") {
    const t = body.target;
    if (t === "verifyToken") await systemPrisma.metaSettings.update({ where: { id: ms.id }, data: { verifyToken: randomBytes(16).toString("hex") } });
    else if (t === "webhookToken") await systemPrisma.metaSettings.update({ where: { id: ms.id }, data: { webhookToken: randomBytes(20).toString("hex") } });
    else if (t === "leadToken") {
      await getCenterSettings(centerId);
      await systemPrisma.centerSettings.update({ where: { centerId }, data: { leadWebhookToken: randomBytes(20).toString("hex") } });
    } else return NextResponse.json({ error: "Noma’lum kalit" }, { status: 400 });
    await audit(session.userId, "META_KEYS_ROTATE", "MetaSettings", centerId, { newValue: { target: t } });
    return NextResponse.json(await state(req, centerId));
  }
  if (body?.action === "syncSpend") {
    try {
      const n = await syncAdSpend(centerId, Math.min(Math.max(Math.round(Number(body.days) || 7), 1), 90));
      return NextResponse.json({ ok: true, rows: n });
    } catch (e) {
      return NextResponse.json({ error: metaErrorText(e) }, { status: 502 });
    }
  }
  return NextResponse.json({ error: "Noma’lum amal" }, { status: 400 });
}
