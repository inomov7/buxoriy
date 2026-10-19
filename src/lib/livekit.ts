import { AccessToken } from "livekit-server-sdk";
import { prisma } from "@/lib/db";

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
  ttl?: string;
}) {
  const config = getLivekitConfig();
  if (!config) throw new Error("LiveKit sozlamalari (.env) to'liq emas");

  const at = new AccessToken(config.apiKey, config.apiSecret, {
    identity: opts.identity,
    name: opts.name,
    ttl: opts.ttl ?? "4h",
  });
  at.addGrant({
    room: opts.room,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  return at.toJwt();
}

/** Xona nomi bo'yicha hozir efirda bo'lgan video xona (bo'lmasa null). */
export function findActiveVideoRoom(room: string) {
  return prisma.videoRoom.findFirst({
    where: { livekitRoom: room, endedAt: null },
    orderBy: { startedAt: "desc" },
  });
}

/** Mehmon ismini tozalash: faqat ko'rsatish uchun, uzunligi cheklangan. */
export function sanitizeDisplayName(raw: string | null | undefined, fallback: string) {
  const cleaned = (raw ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40);
  return cleaned || fallback;
}
