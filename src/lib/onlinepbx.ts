import { systemPrisma } from "@/lib/db";
import { getCenterSettings } from "@/lib/center";

/**
 * OnlinePBX HTTP API (https://api.onlinepbx.ru): har bir markaz o‘z ATS domeni va API kalitini ulaydi.
 *
 * Avtorizatsiya: `{domain}/auth.json` ga API kaliti yuborilib `key_id:key` olinadi va keyingi so‘rovlarda
 * `x-pbx-authentication` sarlavhasida beriladi (kalit 3 kun ishlatilmasa eskiradi — `isNotAuth` kelsa yangilanadi).
 * So‘rov tanasi — application/x-www-form-urlencoded.
 */
const API_BASE = process.env.ONLINEPBX_API_URL || "https://api2.onlinepbx.ru";

export class PbxError extends Error {}

interface PbxResponse<T> {
  status: string | number;
  data?: T;
  comment?: string;
  isNotAuth?: boolean;
  errorCode?: string;
}

export interface PbxConfig {
  centerId: string;
  domain: string;
  apiKey: string;
  sessionKey: string | null;
}

/** ATS tarixidagi bitta qo‘ng‘iroq (`mongo_history/search.json`). */
export interface PbxHistoryItem {
  uuid: string;
  caller_id_number?: string | number;
  destination_number?: string | number;
  start_stamp?: number | string;
  end_stamp?: number | string;
  duration?: number;
  user_talk_time?: number;
  hangup_cause?: string;
  accountcode?: string;
  events?: { type?: string; number?: string | number; answered_stamp?: number }[];
}

/** "alif", "alif.onpbx.ru" yoki "https://alif.onpbx.ru/..." → "alif.onpbx.ru". */
export function normalizePbxDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let d = raw.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0];
  if (!d) return null;
  if (!d.includes(".")) d = `${d}.onpbx.ru`;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null;
}

const ERROR_TEXT: Record<string, string> = {
  USER_NOT_REGISTERED: "Ichki raqam ulanmagan — telefon yoki softphone yoqilganini tekshiring",
  USER_BUSY: "Ichki raqam band",
  NO_ANSWER: "Ichki raqam javob bermadi",
  CALL_REJECTED: "Qo‘ng‘iroq rad etildi",
};

function errorText(r: PbxResponse<unknown>) {
  return (r.errorCode && ERROR_TEXT[r.errorCode]) || r.comment || r.errorCode || "OnlinePBX so‘rovni bajarmadi";
}

async function post<T>(domain: string, path: string, body: Record<string, unknown>, key?: string): Promise<PbxResponse<T>> {
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== null) form.append(k, String(v));
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/${domain}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", ...(key ? { "x-pbx-authentication": key } : {}) },
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new PbxError("OnlinePBX serveriga ulanib bo‘lmadi");
  }
  const json = (await res.json().catch(() => null)) as PbxResponse<T> | null;
  if (!json) throw new PbxError(`OnlinePBX javob bermadi (${res.status})`);
  return json;
}

const ok = (r: PbxResponse<unknown>) => String(r.status) === "1";

async function authenticate(domain: string, apiKey: string): Promise<string> {
  const r = await post<{ key: string; key_id: string }>(domain, "auth.json", { auth_key: apiKey });
  if (!ok(r) || !r.data?.key || !r.data.key_id) throw new PbxError(r.comment || "OnlinePBX: domen yoki API kaliti noto‘g‘ri");
  return `${r.data.key_id}:${r.data.key}`;
}

/** Markazning ATS sozlamalari (ulanmagan bo‘lsa — null). */
export async function getPbxConfig(centerId: string): Promise<PbxConfig | null> {
  const s = await getCenterSettings(centerId);
  if (!s.pbxDomain || !s.pbxApiKey) return null;
  return { centerId, domain: s.pbxDomain, apiKey: s.pbxApiKey, sessionKey: s.pbxSessionKey };
}

/** Kalit bilan so‘rov; kalit eskirgan bo‘lsa bir marta qayta avtorizatsiya qilinadi. */
export async function pbxRequest<T>(cfg: PbxConfig, path: string, body: Record<string, unknown> = {}): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!cfg.sessionKey) {
      cfg.sessionKey = await authenticate(cfg.domain, cfg.apiKey);
      await systemPrisma.centerSettings.update({ where: { centerId: cfg.centerId }, data: { pbxSessionKey: cfg.sessionKey } });
    }
    const r = await post<T>(cfg.domain, path, body, cfg.sessionKey);
    if (r.isNotAuth) {
      cfg.sessionKey = null;
      continue;
    }
    if (!ok(r)) throw new PbxError(errorText(r));
    return r.data as T;
  }
  throw new PbxError("OnlinePBX avtorizatsiyadan o‘tmadi — API kalitini tekshiring");
}

/** Ulanishni tekshirish: kalit bilan kirib, ichki raqamlar ro‘yxatini oladi. */
export async function testPbx(domain: string, apiKey: string) {
  const sessionKey = await authenticate(domain, apiKey);
  const r = await post<unknown[]>(domain, "user/get.json", { fields: "num,name" }, sessionKey);
  if (!ok(r)) throw new PbxError(errorText(r));
  return { sessionKey, extensions: parseExtensions(r.data) };
}

export async function listExtensions(cfg: PbxConfig) {
  return parseExtensions(await pbxRequest<unknown[]>(cfg, "user/get.json", { fields: "num,name" }));
}

function parseExtensions(data: unknown): { num: string; name: string }[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((u) =>
      typeof u === "object" && u
        ? { num: String((u as { num?: unknown }).num ?? ""), name: String((u as { name?: unknown }).name ?? "") }
        : { num: String(u), name: "" }
    )
    .filter((u) => u.num)
    .sort((a, b) => a.num.localeCompare(b.num, undefined, { numeric: true }));
}

/**
 * "Qo‘ng‘iroq qilish": avval xodimning ichki raqami jiringlaydi, javob bergach mijozga ulanadi.
 * `trunk` — mijozga qaysi raqamdan (ATS trunk raqami, `gate_to`) qo‘ng‘iroq qilinadi; bo‘sh bo‘lsa ATS qoidasi bo‘yicha.
 */
export async function originateCall(cfg: PbxConfig, extension: string, phone: string, trunk?: string | null): Promise<string | null> {
  const data = await pbxRequest<{ uuid?: string }>(cfg, "call/now.json", {
    from: extension,
    to: phone.replace(/\D/g, ""),
    gate_to: trunk || undefined,
  });
  return data?.uuid ?? null;
}

export interface PbxTrunk {
  /** ATS ichidagi trunk raqami (`gate_to` uchun) */
  number: string;
  /** Tashqi telefon raqami */
  phone: string;
  description: string;
  /** REGED — ulangan */
  online: boolean;
}

/** Markazning tashqi raqamlari (trunklar). */
export async function listTrunks(cfg: PbxConfig): Promise<PbxTrunk[]> {
  const data = await pbxRequest<unknown>(cfg, "trunks/get.json");
  if (!Array.isArray(data)) return [];
  return data
    .map((t: Record<string, unknown>) => ({
      number: String(t.number ?? ""),
      phone: String(t.name ?? ""),
      description: String(t.description ?? ""),
      online: String(t.status ?? "").toUpperCase() === "REGED",
    }))
    .filter((t) => t.number);
}

export interface PbxWebrtc {
  host: string;
  user: string;
  password: string;
}

/** Ichki raqamning brauzer (WebRTC) ulanish ma'lumotlari. */
export async function getWebrtc(cfg: PbxConfig, extension: string): Promise<PbxWebrtc | null> {
  const data = await pbxRequest<unknown>(cfg, "user/get.json", { num: extension, fields: "num,name,webrtc" });
  const row = (Array.isArray(data) ? data.find((u) => String((u as { num?: unknown }).num) === extension) : data) as
    | { webrtc?: Partial<PbxWebrtc> }
    | undefined;
  const w = row?.webrtc;
  return w?.host && w.user && w.password ? { host: String(w.host), user: String(w.user), password: String(w.password) } : null;
}

/** WSS manzil: sozlamada berilgan bo‘lsa — o‘sha, aks holda ATS bergan host. */
export function webrtcSocketUrl(host: string, override?: string | null): string {
  const raw = (override || host).trim();
  return /^wss?:\/\//i.test(raw) ? raw : `wss://${raw}`;
}

/** Qo‘ng‘iroqlar tarixi (bir so‘rovda ko‘pi bilan 1 hafta). */
export async function fetchHistory(
  cfg: PbxConfig,
  params: { uuid?: string; start_stamp_from?: number; start_stamp_to?: number }
): Promise<PbxHistoryItem[]> {
  const data = await pbxRequest<unknown>(cfg, "mongo_history/search.json", params);
  return Array.isArray(data) ? (data as PbxHistoryItem[]) : [];
}

/** Suhbat yozuvining vaqtinchalik yuklab olish havolasi (yozuv bo‘lmasa — xato). */
export async function recordingUrl(cfg: PbxConfig, uuid: string): Promise<string> {
  const data = await pbxRequest<unknown>(cfg, "mongo_history/search.json", { uuid, download: 1 });
  if (typeof data !== "string" || !/^https?:\/\//.test(data)) throw new PbxError("Bu qo‘ng‘iroqning yozuvi topilmadi");
  return data;
}
