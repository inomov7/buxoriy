import { createHmac, timingSafeEqual } from "crypto";

/**
 * Ulashilgan /student/live havolasi uchun kalit: har bir efir (VideoRoom) uchun alohida,
 * server sirisiz yasab bo‘lmaydi. Efir tugab, yangisi boshlansa — eski havola ishlamaydi.
 */
export function liveGuestKey(videoRoomId: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("JWT_SECRET sozlanmagan");
  return createHmac("sha256", secret).update(`live-guest:${videoRoomId}`).digest("base64url").slice(0, 32);
}

export function liveGuestKeyValid(videoRoomId: string, key: string | null | undefined): boolean {
  if (!key) return false;
  const expected = Buffer.from(liveGuestKey(videoRoomId));
  const given = Buffer.from(key);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
