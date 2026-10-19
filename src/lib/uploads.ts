import path from "path";

/**
 * Yuklangan fayllar `public/` ichida emas — production'da Next.js build'dan keyin
 * qo'shilgan public fayllarni bermaydi. UPLOAD_DIR ni doimiy diskka (volume) yo'naltiring.
 */
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");

/** Eski yozuvlar uchun: avval public/uploads ga saqlangan fayllar. */
export const LEGACY_UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

export const AUDIO_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export const AUDIO_TYPES: Record<string, string> = {
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".webm": "audio/webm",
};

/** Faqat biz yaratgan nomlar: voice_<harflar/raqamlar/_->.<ruxsat etilgan kengaytma> */
export const AUDIO_FILENAME_RE = /^voice_[A-Za-z0-9_-]+\.(m4a|aac|mp3|wav|ogg|opus|webm)$/;

export const AUDIO_URL_PREFIX = "/uploads/audio/";

export function isOwnAudioUrl(url: string): boolean {
  if (!url.startsWith(AUDIO_URL_PREFIX)) return false;
  return AUDIO_FILENAME_RE.test(url.slice(AUDIO_URL_PREFIX.length));
}
