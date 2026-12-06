import path from "path";
import { randomUUID } from "crypto";
import { onVercel, storeFile, UPLOAD_DIR, VERCEL_BODY_LIMIT } from "@/lib/file-store";

/**
 * Yuklangan fayllar `public/` ichida emas — production'da Next.js build'dan keyin
 * qo'shilgan public fayllarni bermaydi. UPLOAD_DIR ni doimiy diskka (volume) yo'naltiring.
 */
// Ombor (disk yoki Vercel Blob) — src/lib/file-store.ts
export { UPLOAD_DIR };

/** Eski yozuvlar uchun: avval public/uploads ga saqlangan fayllar. */
export const LEGACY_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

export const AUDIO_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024; // 8 MB

export const AUDIO_TYPES: Record<string, string> = {
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".webm": "audio/webm",
};

export const IMAGE_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
};

/** Faqat biz yaratgan nomlar: voice_<id>.<ext> / img_<id>.<ext> */
export const AUDIO_FILENAME_RE = /^voice_[A-Za-z0-9_-]+\.(m4a|aac|mp3|wav|ogg|opus|webm)$/;
export const IMAGE_FILENAME_RE = /^img_[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|heic)$/;

export const AUDIO_URL_PREFIX = "/uploads/audio/";
export const IMAGE_URL_PREFIX = "/uploads/images/";

export type UploadKind = "audio" | "image";

export function isOwnAudioUrl(url: string): boolean {
  return url.startsWith(AUDIO_URL_PREFIX) && AUDIO_FILENAME_RE.test(url.slice(AUDIO_URL_PREFIX.length));
}

export function isOwnImageUrl(url: string): boolean {
  return url.startsWith(IMAGE_URL_PREFIX) && IMAGE_FILENAME_RE.test(url.slice(IMAGE_URL_PREFIX.length));
}

/** Chat biriktirmasi turi (o'zimiz bergan URL bo'lsa), aks holda null. */
export function attachmentKind(url: unknown): UploadKind | null {
  if (typeof url !== "string") return null;
  if (isOwnAudioUrl(url)) return "audio";
  if (isOwnImageUrl(url)) return "image";
  return null;
}

/** Rasm faylining haqiqiy formati (sarlavha baytlari bo'yicha) — kengaytmaga ishonmaymiz. */
function sniffImage(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return ".jpg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return ".png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return ".webp";
  if (buf.toString("ascii", 4, 8) === "ftyp" && /^(heic|heix|mif1|msf1)/.test(buf.toString("ascii", 8, 12))) {
    return ".heic";
  }
  return null;
}

export class UploadError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/**
 * Faylni tekshirib saqlaydi va ommaviy URL qaytaradi.
 * `kind` berilmasa — fayl turidan aniqlanadi.
 */
export async function saveUpload(file: File, kind?: UploadKind) {
  const resolved: UploadKind =
    kind ?? (file.type.startsWith("image/") || IMAGE_TYPES[path.extname(file.name).toLowerCase()] ? "image" : "audio");
  // Vercel funksiyasi ~4.5 MB dan katta so‘rov qabul qilmaydi
  const max = Math.min(resolved === "image" ? IMAGE_MAX_BYTES : AUDIO_MAX_BYTES, onVercel() ? VERCEL_BODY_LIMIT : Infinity);
  if (file.size === 0 || file.size > max) {
    throw new UploadError(
      `Fayl hajmi ${Math.round(max / 1024 / 1024)} MB dan oshmasligi kerak`,
      413
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let ext: string;

  if (resolved === "image") {
    const sniffed = sniffImage(buffer);
    if (!sniffed) throw new UploadError("Faqat JPG, PNG, WEBP yoki HEIC rasm qabul qilinadi", 415);
    ext = sniffed;
  } else {
    ext = (path.extname(file.name) || ".m4a").toLowerCase();
    if (!AUDIO_TYPES[ext]) throw new UploadError("Faqat audio fayllar qabul qilinadi", 415);
    if (file.type && !file.type.startsWith("audio/") && file.type !== "application/octet-stream") {
      throw new UploadError("Faqat audio fayllar qabul qilinadi", 415);
    }
  }

  const folder = resolved === "image" ? "images" : "audio";
  const prefix = resolved === "image" ? "img" : "voice";
  const filename = `${prefix}_${randomUUID()}${ext}`;
  await storeFile(`${folder}/${filename}`, buffer, resolved === "image" ? IMAGE_TYPES[ext] : AUDIO_TYPES[ext]);

  return {
    kind: resolved,
    url: `${resolved === "image" ? IMAGE_URL_PREFIX : AUDIO_URL_PREFIX}${filename}`,
    filename,
    size: file.size,
    mime: resolved === "image" ? IMAGE_TYPES[ext] : AUDIO_TYPES[ext],
  };
}
