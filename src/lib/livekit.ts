import { AccessToken, TrackSource } from "livekit-server-sdk";
import { prisma, systemPrisma } from "@/lib/db";
import { stopRecordings } from "@/lib/recording";
import { liveGuestKeyValid } from "@/lib/live-guest";
import { liveKitRoomName } from "@/lib/tenant";

export function getLivekitConfig() {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;
  if (!apiKey || !apiSecret || !wsUrl) return null;
  return { apiKey, apiSecret, wsUrl };
}

/**
 * Identity har bir ishtirokchi uchun yagona bo'lishi kerak (ism emas) —
 * aks holda bir xil ismli ikki kishi bir-birini xonadan chiqarib yuboradi.
 * Ko'rsatiladigan ism `name` maydonida.
 */
export async function createLivekitToken(opts: {
  identity: string;
  name: string;
  room: string;
  /** Xona egasi markaz (VideoRoom / sessiya / o‘quvchi markazi) — LiveKit xonasi shu bilan ajratiladi */
  centerId: string | null;
  ttl?: string;
  /** Ustoz ekran ulasha oladi; o'quvchi va mehmon — faqat mikrofon va kamera */
  isStaff?: boolean;
}) {
  const config = getLivekitConfig();
  if (!config) throw new Error("LiveKit sozlamalari (.env) to'liq emas");

  const at = new AccessToken(config.apiKey, config.apiSecret, {
    identity: opts.identity,
    name: opts.name,
    ttl: opts.ttl ?? "4h",
  });
  at.addGrant({
    // Turli markazlarda guruh nomlari bir xil bo‘lishi mumkin — LiveKit xonasi markaz bilan ajratiladi
    room: liveKitRoomName(opts.room, opts.centerId),
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    ...(opts.isStaff ? {} : { canPublishSources: [TrackSource.MICROPHONE, TrackSource.CAMERA] }),
  });
  return at.toJwt();
}

/** Ustoz brauzeridan shuncha vaqt signal kelmasa, efir uzilgan hisoblanadi. */
export const LIVE_STALE_MS = 3 * 60 * 1000;
let lastStaleSweep = 0;

/**
 * Ustoz brauzerni yopib qo'ygan yoki interneti butunlay uzilgan efirlarni yopadi —
 * aks holda o'quvchilarga "efir davom etmoqda" deb abadiy ko'rinib turadi.
 * Ko'p chaqirilsa ham bazaga 20 soniyada bir martadan ko'p murojaat qilmaydi.
 */
export async function closeStaleVideoRooms() {
  const now = Date.now();
  if (now - lastStaleSweep < 20_000) return;
  lastStaleSweep = now;
  const cutoff = new Date(now - LIVE_STALE_MS);
  try {
    const stale = await prisma.videoRoom.findMany({
      where: {
        endedAt: null,
        OR: [{ lastSeenAt: { lt: cutoff } }, { lastSeenAt: null, startedAt: { lt: cutoff } }],
      },
      select: { id: true, startedAt: true, lastSeenAt: true },
    });
    for (const room of stale) {
      const endedAt = room.lastSeenAt ?? room.startedAt;
      await prisma.videoRoom.update({
        where: { id: room.id },
        data: {
          endedAt,
          duration: Math.max(1, Math.round((endedAt.getTime() - room.startedAt.getTime()) / 60000)),
        },
      });
      void stopRecordings(room.id);
    }
  } catch (e) {
    console.error("Eskirgan efirlarni yopishda xato:", e);
  }
}

/** Xona nomi bo'yicha hozir efirda bo'lgan video xona (bo'lmasa null). */
export async function findActiveVideoRoom(room: string) {
  await closeStaleVideoRooms();
  return prisma.videoRoom.findFirst({
    where: { livekitRoom: room, endedAt: null },
    orderBy: { startedAt: "desc" },
  });
}

/**
 * Mehmon uchun efirdagi xona: bir xil nomli xonalar turli markazlarda bir vaqtda efirda
 * bo‘lishi mumkin, shuning uchun mehmon kaliti qaysi efirga mos kelsa — o‘sha.
 */
export async function findGuestVideoRoom(room: string, key: string | null | undefined) {
  if (!key) return null;
  await closeStaleVideoRooms();
  const candidates = await systemPrisma.videoRoom.findMany({
    where: { livekitRoom: room, endedAt: null },
    orderBy: { startedAt: "desc" },
  });
  return candidates.find((vr) => liveGuestKeyValid(vr.id, key)) ?? null;
}

/** Mehmon ismini tozalash: faqat ko'rsatish uchun, uzunligi cheklangan. */
export function sanitizeDisplayName(raw: string | null | undefined, fallback: string) {
  const cleaned = (raw ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40);
  return cleaned || fallback;
}
