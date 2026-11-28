import { createHmac, randomBytes, timingSafeEqual } from "crypto";

/**
 * Meta (Facebook / Instagram) Graph API — reklama lidlari (Lead Ads) uchun.
 *
 * Platforma darajasidagi sozlash (.env, Creator bir marta qiladi):
 *   META_APP_ID, META_APP_SECRET        — developers.facebook.com dagi ilova
 *   META_WEBHOOK_VERIFY_TOKEN           — webhook'ni tasdiqlash uchun ixtiyoriy maxfiy so‘z
 *   META_GRAPH_VERSION                  — masalan v24.0 (Meta har ~2 yilda eski versiyalarni o‘chiradi)
 *   PUBLIC_BASE_URL                     — https://crm.example.uz (OAuth qaytish manzili uchun)
 * Markaz sozlamalarda "Facebook bilan ulash" ni bosadi — sahifa tokeni shifrlab saqlanadi.
 */
export const GRAPH_VERSION = /^v\d+\.\d+$/.test(process.env.META_GRAPH_VERSION ?? "") ? process.env.META_GRAPH_VERSION! : "v24.0";
export const isGraphVersion = (v: unknown): v is string => typeof v === "string" && /^v\d{1,3}\.\d{1,2}$/.test(v);

/**
 * So‘rov konteksti: qaysi Graph versiyasi va (token shu ilovaniki bo‘lsa) qaysi ilova siri bilan appsecret_proof.
 * Markaz o‘z Facebook ilovasini sozlagan bo‘lsa — uning kalitlari, aks holda platformaniki (.env).
 */
export interface MetaCtx {
  version?: string;
  appSecret?: string;
}

/** Facebook ilovasi: App ID + App Secret (markazniki yoki platformaniki). */
export interface MetaApp {
  appId: string;
  appSecret: string;
  source: "center" | "platform";
}

/** OAuth'da so‘raladigan ruxsatlar: sahifalar ro‘yxati, lidlarni o‘qish, webhook obunasi, reklama nomlari. */
export const OAUTH_SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_metadata", "pages_manage_ads", "leads_retrieval", "ads_read"];

/** Platforma (.env) ilovasi — markaz o‘zinikini sozlamagan bo‘lsa ishlatiladi. */
export function metaAppConfig(): MetaApp | null {
  const appId = process.env.META_APP_ID?.trim();
  const appSecret = process.env.META_APP_SECRET?.trim();
  return appId && appSecret ? { appId, appSecret, source: "platform" } : null;
}

export function publicBaseUrl(fallbackOrigin: string) {
  return (process.env.PUBLIC_BASE_URL || fallbackOrigin).replace(/\/$/, "");
}

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
    readonly subcode?: number
  ) {
    super(message);
  }
  /** Token eskirgan / bekor qilingan / parol o‘zgargan — qayta ulash kerak. */
  get isTokenError() {
    return this.code === 190 || this.code === 102 || [458, 459, 460, 463, 464, 467, 492].includes(this.subcode ?? 0);
  }
  /** Ruxsat yo‘q (masalan, ads_read berilmagan). */
  get isPermissionError() {
    return this.code === 10 || this.code === 200 || (this.code !== undefined && this.code >= 200 && this.code < 300);
  }
  /** So‘rovlar limiti — keyinroq qayta urinish kerak. */
  get isRateLimit() {
    return [4, 17, 32, 613, 80001].includes(this.code ?? 0);
  }
}

/** Foydalanuvchiga tushunarli matn. */
export function metaErrorText(e: unknown): string {
  if (e instanceof MetaApiError) {
    if (e.isTokenError) return "Facebook tokeni eskirgan yoki bekor qilingan — sahifani qayta ulang";
    if (e.isRateLimit) return "Facebook so‘rovlar limiti — birozdan keyin o‘zi qayta urinadi";
    if (e.isPermissionError) return `Facebook ruxsati yetarli emas: ${e.message}`;
    return `Facebook xatosi: ${e.message}`;
  }
  return e instanceof Error ? e.message : String(e);
}

function appSecretProof(token: string, appSecret: string) {
  return createHmac("sha256", appSecret).update(token).digest("hex");
}

interface CallOpts {
  method?: "GET" | "POST" | "DELETE";
  params?: Record<string, string | number | undefined>;
  token?: string;
  ctx?: MetaCtx;
}

async function graph<T>(path: string, opts: CallOpts = {}): Promise<T> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined) params.set(k, String(v));
  if (opts.token) {
    params.set("access_token", opts.token);
    // Token shu ilovaniki bo‘lsa — appsecret_proof (qo‘lda kiritilgan begona token uchun emas)
    if (opts.ctx?.appSecret) params.set("appsecret_proof", appSecretProof(opts.token, opts.ctx.appSecret));
  }
  const method = opts.method ?? "GET";
  const version = isGraphVersion(opts.ctx?.version) ? opts.ctx!.version : GRAPH_VERSION;
  const url = `https://graph.facebook.com/${version}/${path.replace(/^\//, "")}`;
  let res: Response;
  try {
    res =
      method === "GET"
        ? await fetch(`${url}?${params}`, { signal: AbortSignal.timeout(20_000) })
        : await fetch(url, {
            method,
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: params,
            signal: AbortSignal.timeout(20_000),
          });
  } catch (e) {
    throw new MetaApiError(`Facebook bilan bog‘lanib bo‘lmadi (${e instanceof Error ? e.name : "tarmoq"})`, 0);
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: { message?: string; code?: number; error_subcode?: number } }) | null;
  if (!res.ok || !data || data.error) {
    const err = data?.error;
    throw new MetaApiError(err?.message?.slice(0, 300) || `HTTP ${res.status}`, res.status, err?.code, err?.error_subcode);
  }
  return data;
}

// ─── OAuth ("Facebook bilan ulash") ─────────────────────────────────────────

const STATE_TTL_MS = 15 * 60_000;

function stateSecret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET sozlanmagan");
  return s;
}

/** OAuth state: qaysi markaz va qaysi xodim ulayapti (imzolangan, 15 daqiqa amal qiladi). */
export function signOAuthState(centerId: string, userId: string, appId: string) {
  const payload = Buffer.from(JSON.stringify({ c: centerId, u: userId, a: appId, n: randomBytes(8).toString("hex"), e: Date.now() + STATE_TTL_MS })).toString("base64url");
  const sig = createHmac("sha256", stateSecret()).update(`meta-oauth:${payload}`).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyOAuthState(state: string | null): { centerId: string; userId: string; appId: string } | null {
  if (!state) return null;
  const [payload, sig] = state.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", stateSecret()).update(`meta-oauth:${payload}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { c: string; u: string; a: string; e: number };
    if (!data.c || !data.u || !data.a || Date.now() > data.e) return null;
    return { centerId: data.c, userId: data.u, appId: data.a };
  } catch {
    return null;
  }
}

export function oauthDialogUrl(app: MetaApp, redirectUri: string, state: string, version?: string) {
  const q = new URLSearchParams({ client_id: app.appId, redirect_uri: redirectUri, state, response_type: "code", scope: OAUTH_SCOPES.join(",") });
  return `https://www.facebook.com/${isGraphVersion(version) ? version : GRAPH_VERSION}/dialog/oauth?${q}`;
}

/** code → uzoq muddatli foydalanuvchi tokeni (undan olingan sahifa tokenlari muddatsiz bo‘ladi). */
export async function exchangeOAuthCode(app: MetaApp, code: string, redirectUri: string, ctx: MetaCtx = {}): Promise<string> {
  const short = await graph<{ access_token: string }>("oauth/access_token", {
    ctx: { version: ctx.version },
    params: { client_id: app.appId, client_secret: app.appSecret, redirect_uri: redirectUri, code },
  });
  const long = await graph<{ access_token: string }>("oauth/access_token", {
    ctx: { version: ctx.version },
    params: { grant_type: "fb_exchange_token", client_id: app.appId, client_secret: app.appSecret, fb_exchange_token: short.access_token },
  });
  return long.access_token;
}

/** App ID va App Secret to‘g‘riligini tekshirish (ilova tokeni olinadi). */
export async function validateAppCredentials(appId: string, appSecret: string, ctx: MetaCtx = {}) {
  await graph<{ access_token: string }>("oauth/access_token", {
    ctx: { version: ctx.version },
    params: { client_id: appId, client_secret: appSecret, grant_type: "client_credentials" },
  });
}

export interface MetaPageAccount {
  id: string;
  name: string;
  access_token?: string;
  tasks?: string[];
}

/** Foydalanuvchi boshqaradigan sahifalar va ularning tokenlari. */
export async function listUserPages(userToken: string, ctx: MetaCtx = {}): Promise<MetaPageAccount[]> {
  const out: MetaPageAccount[] = [];
  let after: string | undefined;
  for (let i = 0; i < 5; i++) {
    const r = await graph<{ data: MetaPageAccount[]; paging?: { cursors?: { after?: string }; next?: string } }>("me/accounts", {
      token: userToken,
      ctx,
      params: { fields: "id,name,access_token,tasks", limit: 100, after },
    });
    out.push(...r.data);
    if (!r.paging?.next || !r.paging.cursors?.after) break;
    after = r.paging.cursors.after;
  }
  return out;
}

/** Token kimniki: sahifa tokeni bo‘lsa — sahifa id va nomi qaytadi. */
export async function whoAmI(token: string, ctx: MetaCtx = {}) {
  return graph<{ id: string; name: string }>("me", { token, ctx, params: { fields: "id,name" } });
}

/** Foydalanuvchi tokeni + sahifa id → sahifa tokeni. */
export async function pageTokenFromUserToken(pageId: string, userToken: string, ctx: MetaCtx = {}) {
  return graph<{ id: string; name: string; access_token?: string }>(encodeURIComponent(pageId), {
    token: userToken,
    ctx,
    params: { fields: "id,name,access_token" },
  });
}

/** Sahifani ilovaning leadgen webhook'iga obuna qilish. */
export async function subscribePageToLeads(pageId: string, pageToken: string, ctx: MetaCtx = {}) {
  await graph<{ success: boolean }>(`${encodeURIComponent(pageId)}/subscribed_apps`, {
    method: "POST",
    token: pageToken,
    ctx,
    params: { subscribed_fields: "leadgen" },
  });
}

export async function unsubscribePage(pageId: string, pageToken: string, ctx: MetaCtx = {}) {
  await graph<{ success: boolean }>(`${encodeURIComponent(pageId)}/subscribed_apps`, { method: "DELETE", token: pageToken, ctx });
}

// ─── Lidlar ─────────────────────────────────────────────────────────────────

export interface MetaLeadData {
  id: string;
  created_time?: string;
  field_data?: { name: string; values?: string[] }[];
  form_id?: string;
  ad_id?: string;
  ad_name?: string;
  adset_id?: string;
  adset_name?: string;
  campaign_id?: string;
  campaign_name?: string;
  platform?: string;
  is_organic?: boolean;
}

// Kampaniya/reklama nomlari ads_read ruxsatini talab qiladi — bo‘lmasa kamroq maydon bilan qayta so‘raymiz
const LEAD_FIELD_SETS = [
  "id,created_time,field_data,form_id,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,platform,is_organic",
  "id,created_time,field_data,form_id,ad_id,adset_id,campaign_id,platform,is_organic",
  "id,created_time,field_data,form_id,ad_id",
];

export async function fetchLead(leadgenId: string, pageToken: string, ctx: MetaCtx = {}): Promise<MetaLeadData> {
  let last: unknown;
  for (const fields of LEAD_FIELD_SETS) {
    try {
      return await graph<MetaLeadData>(encodeURIComponent(leadgenId), { token: pageToken, ctx, params: { fields } });
    } catch (e) {
      last = e;
      // Token/limit xatosi — maydonlarni kamaytirish yordam bermaydi
      if (e instanceof MetaApiError && (e.isTokenError || e.isRateLimit || e.status === 0)) throw e;
    }
  }
  throw last;
}

export interface MetaForm {
  id: string;
  name: string;
  status?: string;
}

export async function listLeadForms(pageId: string, pageToken: string, ctx: MetaCtx = {}): Promise<MetaForm[]> {
  const out: MetaForm[] = [];
  let after: string | undefined;
  for (let i = 0; i < 5; i++) {
    const r = await graph<{ data: MetaForm[]; paging?: { cursors?: { after?: string }; next?: string } }>(`${encodeURIComponent(pageId)}/leadgen_forms`, {
      token: pageToken,
      ctx,
      params: { fields: "id,name,status", limit: 100, after },
    });
    out.push(...r.data);
    if (!r.paging?.next || !r.paging.cursors?.after) break;
    after = r.paging.cursors.after;
  }
  return out;
}

/** Formadagi `since` dan keyingi lidlar (zaxira sinxron: webhook kelmay qolsa ham lid yo‘qolmasin). */
export async function listFormLeadIds(formId: string, pageToken: string, ctx: MetaCtx, since: Date): Promise<{ id: string; created_time?: string; ad_id?: string }[]> {
  const out: { id: string; created_time?: string; ad_id?: string }[] = [];
  const filtering = JSON.stringify([{ field: "time_created", operator: "GREATER_THAN", value: Math.floor(since.getTime() / 1000) }]);
  let after: string | undefined;
  for (let i = 0; i < 10; i++) {
    const r = await graph<{ data: { id: string; created_time?: string; ad_id?: string }[]; paging?: { cursors?: { after?: string }; next?: string } }>(
      `${encodeURIComponent(formId)}/leads`,
      { token: pageToken, ctx, params: { fields: "id,created_time,ad_id", filtering, limit: 100, after } }
    );
    out.push(...r.data);
    if (!r.paging?.next || !r.paging.cursors?.after) break;
    after = r.paging.cursors.after;
  }
  return out;
}

// ─── Webhook ────────────────────────────────────────────────────────────────

/** X-Hub-Signature-256: "sha256=<hex>" — xom tana ustidan ilova siri bilan HMAC. */
export function verifyWebhookSignature(rawBody: string, header: string | null, appSecret: string | null | undefined): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Meta lid platformasi → CRM manbasi. */
export function platformName(raw?: string | null): "instagram" | "facebook" | "messenger" | "whatsapp" | null {
  const p = (raw ?? "").toLowerCase();
  if (p === "ig" || p.includes("instagram")) return "instagram";
  if (p === "fb" || p.includes("facebook")) return "facebook";
  if (p.includes("messenger")) return "messenger";
  if (p.includes("whatsapp") || p === "wa") return "whatsapp";
  return null;
}

// ─── Conversions API (lid bosqichlarini Meta'ga qaytarish) ───────────────────

/** Dataset (Pixel) ga kirish bormi — sozlashda tekshiriladi. */
export async function checkDataset(datasetId: string, token: string, ctx: MetaCtx = {}) {
  return graph<{ id: string; name?: string }>(encodeURIComponent(datasetId), { token, ctx: { version: ctx.version }, params: { fields: "id,name" } });
}

/** `dataJson` — tayyor JSON massiv (lead_id katta son bo‘lgani uchun qo‘lda yig‘iladi). */
export async function sendConversionEvents(datasetId: string, token: string, dataJson: string, testEventCode?: string | null, ctx: MetaCtx = {}) {
  return graph<{ events_received?: number; messages?: string[]; fbtrace_id?: string }>(`${encodeURIComponent(datasetId)}/events`, {
    method: "POST",
    token,
    ctx: { version: ctx.version },
    params: { data: dataJson, test_event_code: testEventCode || undefined },
  });
}

// ─── Marketing API (reklama xarajati) ───────────────────────────────────────

export const normalizeAdAccount = (v: string) => {
  const d = v.trim().replace(/^act_/i, "");
  return /^\d{5,25}$/.test(d) ? `act_${d}` : null;
};

/** Reklama hisobi nomi va valyutasi (sozlashda tekshiriladi). */
export async function adAccountInfo(adAccountId: string, token: string, ctx: MetaCtx = {}) {
  return graph<{ id: string; name?: string; currency?: string; account_status?: number }>(encodeURIComponent(adAccountId), {
    token,
    ctx: { version: ctx.version },
    params: { fields: "id,name,currency,account_status" },
  });
}

export interface InsightRow {
  date_start: string;
  campaign_id?: string;
  campaign_name?: string;
  publisher_platform?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  account_currency?: string;
}

/** Kunlik × kampaniya × platforma xarajati (since/until — YYYY-MM-DD). */
export async function fetchCampaignInsights(adAccountId: string, token: string, since: string, until: string, ctx: MetaCtx = {}): Promise<InsightRow[]> {
  const out: InsightRow[] = [];
  let after: string | undefined;
  for (let i = 0; i < 20; i++) {
    const r = await graph<{ data: InsightRow[]; paging?: { cursors?: { after?: string }; next?: string } }>(`${encodeURIComponent(adAccountId)}/insights`, {
      token,
      ctx: { version: ctx.version },
      params: {
        level: "campaign",
        fields: "campaign_id,campaign_name,spend,impressions,clicks,account_currency",
        breakdowns: "publisher_platform",
        time_increment: 1,
        time_range: JSON.stringify({ since, until }),
        limit: 500,
        after,
      },
    });
    out.push(...r.data);
    if (!r.paging?.next || !r.paging.cursors?.after) break;
    after = r.paging.cursors.after;
  }
  return out;
}
