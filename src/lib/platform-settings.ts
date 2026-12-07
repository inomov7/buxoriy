import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";
import { systemPrisma } from "@/lib/db";
import { appSecret } from "@/lib/app-secret";

/**
 * Platforma egasining (CREATOR) yagona Click/Payme merchant sozlamalari.
 * Qiymat bazada bo‘lsa — u ishlatiladi, aks holda shu nomdagi env o‘zgaruvchisi.
 * Maxfiy qiymatlar AES-256-GCM bilan shifrlanadi; kalit serverdagi
 * SETTINGS_ENCRYPTION_KEY (bo‘lmasa JWT_SECRET) dan HKDF orqali olinadi.
 */

export const PAYMENT_SETTING_KEYS = [
  "PAYMENT_TEST_MODE",
  "PAYME_MERCHANT_ID",
  "PAYME_KEY",
  "PAYME_TEST_KEY",
  "PAYME_CHECKOUT_URL",
  "PAYME_IKPU_CODE",
  "PAYME_PACKAGE_CODE",
  "PAYME_VAT_PERCENT",
  "CLICK_SERVICE_ID",
  "CLICK_MERCHANT_ID",
  "CLICK_SECRET_KEY",
  "CLICK_MERCHANT_USER_ID",
  "PAYMENT_RETURN_URL",
  "PLATFORM_COMMISSION_PERCENT",
] as const;
export type PaymentSettingKey = (typeof PAYMENT_SETTING_KEYS)[number];

export const SECRET_KEYS = new Set<PaymentSettingKey>(["PAYME_KEY", "PAYME_TEST_KEY", "CLICK_SECRET_KEY"]);

export class SettingsError extends Error {}

// ── Shifrlash ─────────────────────────────────────────────────────────────

let cachedKey: Buffer | null = null;
function encryptionKey(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = process.env.SETTINGS_ENCRYPTION_KEY || appSecret();
  if (!secret || secret.length < 32) {
    throw new Error("SETTINGS_ENCRYPTION_KEY (yoki JWT_SECRET) kamida 32 belgidan iborat bo‘lishi shart");
  }
  cachedKey = Buffer.from(hkdfSync("sha256", secret, "edu-crm", "platform-settings/v1", 32));
  return cachedKey;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(":");
  if (version !== "v1" || !iv || !tag || data === undefined) throw new Error("Shifrlangan qiymat formati noto‘g‘ri");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

// ── O‘qish (qisqa kesh bilan) ─────────────────────────────────────────────

export type SettingSource = "db" | "env" | null;
type Resolved = Record<PaymentSettingKey, { value: string | null; source: SettingSource }>;

const TTL_MS = 30_000;
let cache: { at: number; data: Promise<Resolved> } | null = null;

export function invalidatePaymentSettings() {
  cache = null;
}

async function load(): Promise<Resolved> {
  const rows = await systemPrisma.platformSetting.findMany({
    where: { key: { in: [...PAYMENT_SETTING_KEYS] } },
  });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const out = {} as Resolved;
  for (const key of PAYMENT_SETTING_KEYS) {
    const row = byKey.get(key);
    let value: string | null = null;
    if (row) {
      try {
        value = row.secret ? decryptSecret(row.value) : row.value;
      } catch (e) {
        // Kalit almashtirilgan bo‘lsa — env'ga qaytamiz, lekin xatoni yashirmaymiz
        console.error(`Platforma sozlamasini o‘qib bo‘lmadi (${key}):`, e);
      }
    }
    if (value) out[key] = { value, source: "db" };
    else out[key] = process.env[key] ? { value: process.env[key]!, source: "env" } : { value: null, source: null };
  }
  return out;
}

async function resolved(): Promise<Resolved> {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    const data = load();
    cache = { at: Date.now(), data };
    data.catch(() => {
      if (cache?.data === data) cache = null;
    });
  }
  return cache.data;
}

export async function paymentSettings(): Promise<Record<PaymentSettingKey, string | null>> {
  const r = await resolved();
  return Object.fromEntries(PAYMENT_SETTING_KEYS.map((k) => [k, r[k].value])) as Record<PaymentSettingKey, string | null>;
}

// ── Creator paneli uchun ko‘rinish (maxfiylar niqoblangan) ────────────────

export function maskSecret(value: string) {
  return value.length <= 4 ? "••••" : `••••••${value.slice(-4)}`;
}

export interface SettingView {
  key: PaymentSettingKey;
  secret: boolean;
  /** Maxfiy bo‘lmaganlar — to‘liq; maxfiylar — faqat niqoblangan ko‘rinish */
  value: string | null;
  source: SettingSource;
}

export async function paymentSettingsView(): Promise<SettingView[]> {
  const r = await resolved();
  return PAYMENT_SETTING_KEYS.map((key) => {
    const { value, source } = r[key];
    const secret = SECRET_KEYS.has(key);
    return { key, secret, source, value: value && secret ? maskSecret(value) : value };
  });
}

// ── Saqlash ───────────────────────────────────────────────────────────────

function validate(key: PaymentSettingKey, v: string): string {
  const fail = (msg: string) => {
    throw new SettingsError(`${key}: ${msg}`);
  };
  if (v.length > 500) fail("juda uzun");
  switch (key) {
    case "PAYMENT_TEST_MODE":
      if (v !== "1" && v !== "0") fail("1 yoki 0 bo‘lishi kerak");
      break;
    case "PAYME_CHECKOUT_URL":
    case "PAYMENT_RETURN_URL": {
      let url: URL | null = null;
      try {
        url = new URL(v);
      } catch {
        fail("to‘liq manzil kiriting (https://...)");
      }
      if (key === "PAYME_CHECKOUT_URL") {
        if (url?.protocol !== "https:") fail("https:// bilan boshlanishi kerak");
        return v.replace(/\/+$/, "");
      }
      // Qaytish manzili ilova sxemasi ham bo‘lishi mumkin (masalan, alifacademy://payment)
      if (["javascript:", "data:", "file:", "http:"].includes(url?.protocol ?? "")) fail("https:// yoki ilova sxemasi bo‘lishi kerak");
      // Payme parametrlari ";" bilan ajratiladi — manzilda bo‘lmasligi kerak
      if (v.includes(";")) fail("';' belgisi bo‘lmasligi kerak");
      break;
    }
    case "CLICK_SERVICE_ID":
    case "CLICK_MERCHANT_ID":
    case "CLICK_MERCHANT_USER_ID":
      if (!/^\d{1,12}$/.test(v)) fail("faqat raqamlar");
      break;
    case "PAYME_VAT_PERCENT": {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 100) fail("0–100 oralig‘idagi butun son");
      break;
    }
    case "PLATFORM_COMMISSION_PERCENT": {
      const n = Number(v.replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 50) fail("0–50 oralig‘idagi foiz");
      return String(Math.round(n * 100) / 100);
    }
    case "PAYME_IKPU_CODE":
    case "PAYME_PACKAGE_CODE":
      if (!/^\d{1,20}$/.test(v)) fail("faqat raqamlar");
      break;
    default:
      if (/\s/.test(v)) fail("bo‘sh joy bo‘lmasligi kerak");
  }
  return v;
}

/**
 * values: maxfiy bo‘lmagan maydonda bo‘sh qator — bazadagi qiymat o‘chadi (env'ga qaytadi);
 * maxfiy maydonda bo‘sh qator — eski qiymat saqlanadi. `clear` — maxfiylarni o‘chirish.
 * O‘zgargan kalitlar ro‘yxatini qaytaradi (qiymatlarsiz — audit uchun).
 */
export async function savePaymentSettings(
  values: Partial<Record<string, unknown>>,
  clear: string[],
  userId: string
): Promise<PaymentSettingKey[]> {
  const before = await load();
  const upserts: { key: PaymentSettingKey; value: string; secret: boolean }[] = [];
  const deletes: PaymentSettingKey[] = [];

  for (const key of PAYMENT_SETTING_KEYS) {
    const secret = SECRET_KEYS.has(key);
    if (secret && clear.includes(key)) {
      if (before[key].source === "db") deletes.push(key);
      continue;
    }
    if (!(key in values)) continue;
    const raw = values[key];
    if (raw !== null && typeof raw !== "string") throw new SettingsError(`${key}: qiymat matn bo‘lishi kerak`);
    const v = (raw ?? "").trim();
    if (!v) {
      if (!secret && before[key].source === "db") deletes.push(key);
      continue;
    }
    const clean = validate(key, v);
    if (before[key].source === "db" && before[key].value === clean) continue;
    upserts.push({ key, value: secret ? encryptSecret(clean) : clean, secret });
  }

  if (upserts.length || deletes.length) {
    await systemPrisma.$transaction([
      ...upserts.map((u) =>
        systemPrisma.platformSetting.upsert({
          where: { key: u.key },
          create: { ...u, updatedById: userId },
          update: { value: u.value, secret: u.secret, updatedById: userId },
        })
      ),
      systemPrisma.platformSetting.deleteMany({ where: { key: { in: deletes } } }),
    ]);
  }
  invalidatePaymentSettings();
  return [...upserts.map((u) => u.key), ...deletes];
}
