import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";
import { appSecret } from "@/lib/app-secret";

/**
 * Bazada saqlanadigan maxfiy tokenlar (masalan, Facebook sahifa tokeni) uchun AES-256-GCM.
 * Kalit SETTINGS_ENCRYPTION_KEY (bo‘lmasa JWT_SECRET) dan HKDF orqali olinadi — baza o‘g‘irlansa ham
 * tokenlar ochiq ko‘rinmaydi. Format: "v1:<iv>:<tag>:<shifr>" (base64url).
 */
const PREFIX = "v1:";

let cachedKey: Buffer | null = null;
function key(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = process.env.SETTINGS_ENCRYPTION_KEY || appSecret();
  if (!secret || secret.length < 32) {
    throw new Error("SETTINGS_ENCRYPTION_KEY (yoki JWT_SECRET) kamida 32 belgidan iborat bo‘lishi shart");
  }
  cachedKey = Buffer.from(hkdfSync("sha256", secret, "edu-crm", "secret-box:v1", 32));
  return cachedKey;
}

export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64url")).join(":");
}

export function openSecret(sealed: string): string {
  if (!sealed.startsWith(PREFIX)) throw new Error("Shifrlangan qiymat formati noto‘g‘ri");
  const [iv, tag, data] = sealed.slice(PREFIX.length).split(":").map((p) => Buffer.from(p, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
