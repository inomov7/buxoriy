import { createHash, createHmac } from "crypto";
import {
  EgressClient,
  EgressStatus,
  EncodedFileOutput,
  EncodedFileType,
  EncodingOptionsPreset,
  S3Upload,
  type EgressInfo,
} from "livekit-server-sdk";
import { prisma } from "@/lib/db";
import { liveKitRoomName } from "@/lib/tenant";

/**
 * Jonli darslarni avtomatik yozib olish (LiveKit RoomComposite Egress → S3-mos xotira).
 * Ixtiyoriy: RECORDING_S3_* sozlanmagan bo'lsa, hamma funksiya jimgina hech narsa qilmaydi.
 */
function getRecordingConfig() {
  if (process.env.RECORDING_ENABLED === "false") return null;
  const bucket = process.env.RECORDING_S3_BUCKET;
  const accessKey = process.env.RECORDING_S3_ACCESS_KEY;
  const secret = process.env.RECORDING_S3_SECRET_KEY;
  const host = process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  if (!bucket || !accessKey || !secret || !host || !apiKey || !apiSecret) return null;
  return {
    bucket,
    accessKey,
    secret,
    region: process.env.RECORDING_S3_REGION || "us-east-1",
    // Cloudflare R2, MinIO, DigitalOcean Spaces va h.k. uchun; AWS S3 uchun bo'sh
    endpoint: (process.env.RECORDING_S3_ENDPOINT || "").replace(/\/+$/, ""),
    forcePathStyle: process.env.RECORDING_S3_FORCE_PATH_STYLE === "true",
    // Bucket ochiq (CDN) bo'lsa — imzosiz to'g'ridan-to'g'ri havola
    publicBaseUrl: (process.env.RECORDING_PUBLIC_BASE_URL || "").replace(/\/+$/, ""),
    livekit: { host, apiKey, apiSecret },
  };
}

export function isRecordingEnabled() {
  return getRecordingConfig() !== null;
}

function egressClient(config: NonNullable<ReturnType<typeof getRecordingConfig>>) {
  return new EgressClient(config.livekit.host, config.livekit.apiKey, config.livekit.apiSecret);
}

const ACTIVE_STATUSES = ["RECORDING"] as const;
/** Bir xona uchun egress'ni ketma-ket ikki marta boshlab yubormaslik uchun. */
const inFlight = new Set<string>();
/** Muvaffaqiyatsiz urinish yoki holat tekshiruvidan keyin qayta urinishgacha kutish (heartbeat 30 s). */
const RETRY_MS = 25_000;
const lastAttempt = new Map<string, number>();

function fileKeyFor(room: { livekitRoom: string; groupId: string }) {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const safeRoom = room.livekitRoom.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60) || "dars";
  return `recordings/${room.groupId}/${day}/${safeRoom}-${now.getTime()}.mp4`;
}

/**
 * Efir uchun yozuv ishlayotganini ta'minlaydi: yo'q bo'lsa boshlaydi, tugab qolgan bo'lsa
 * (masalan, xona hali ochilmagan paytda boshlangan va xato bergan) qayta boshlaydi.
 * Efir boshlanishida va har heartbeat'da chaqiriladi; xatolarni o'zi yutadi.
 */
export async function ensureRecording(room: {
  id: string;
  livekitRoom: string;
  groupId: string;
  teacherId: string;
  centerId: string | null;
}) {
  const config = getRecordingConfig();
  if (!config || inFlight.has(room.id)) return;
  const now = Date.now();
  if (now - (lastAttempt.get(room.id) ?? 0) < RETRY_MS) return;
  lastAttempt.set(room.id, now);
  inFlight.add(room.id);
  try {
    const client = egressClient(config);
    const active = await prisma.lessonRecording.findMany({
      where: { videoRoomId: room.id, status: { in: [...ACTIVE_STATUSES] } },
      select: { egressId: true },
    });
    if (active.length > 0) {
      // Webhook sozlanmagan bo'lishi mumkin — egress hali ishlayaptimi, o'zimiz tekshiramiz
      let stillRunning = false;
      for (const rec of active) {
        const [info] = await client.listEgress({ egressId: rec.egressId });
        if (info) await applyEgressInfo(info);
        if (info && (info.status === EgressStatus.EGRESS_STARTING || info.status === EgressStatus.EGRESS_ACTIVE)) {
          stillRunning = true;
        }
      }
      if (stillRunning) return;
    }

    const fileKey = fileKeyFor(room);
    const output = new EncodedFileOutput({
      fileType: EncodedFileType.MP4,
      filepath: fileKey,
      output: {
        case: "s3",
        value: new S3Upload({
          accessKey: config.accessKey,
          secret: config.secret,
          region: config.region,
          endpoint: config.endpoint,
          bucket: config.bucket,
          forcePathStyle: config.forcePathStyle,
        }),
      },
    });
    // LiveKit xonasi markaz bo‘yicha nomlanadi (src/lib/tenant.ts). `void` bilan chaqirilgani uchun
    // so‘rov konteksti yo‘q bo‘lishi mumkin — markaz sessiyadan emas, efirning o‘zidan olinadi
    const info = await client.startRoomCompositeEgress(liveKitRoomName(room.livekitRoom, room.centerId), output, {
      layout: "speaker",
      encodingOptions: EncodingOptionsPreset.H264_720P_30,
    });
    await prisma.lessonRecording.create({
      data: {
        videoRoomId: room.id,
        groupId: room.groupId,
        teacherId: room.teacherId,
        egressId: info.egressId,
        fileKey,
      },
    });
  } catch (e) {
    console.error("Dars yozuvini boshlashda xato:", e);
  } finally {
    inFlight.delete(room.id);
  }
}

/** Efir tugaganda (ustoz yakunladi yoki signal yo'qligi uchun yopildi) yozuvni to'xtatadi. */
export async function stopRecordings(videoRoomId: string) {
  const config = getRecordingConfig();
  if (!config) return;
  lastAttempt.delete(videoRoomId);
  try {
    const active = await prisma.lessonRecording.findMany({
      where: { videoRoomId, status: { in: [...ACTIVE_STATUSES] } },
      select: { egressId: true },
    });
    const client = egressClient(config);
    for (const rec of active) {
      try {
        await applyEgressInfo(await client.stopEgress(rec.egressId));
      } catch {
        // Egress allaqachon tugagan bo'lishi mumkin (xona bo'shab qolgani uchun) — holatini olamiz
        const [info] = await client.listEgress({ egressId: rec.egressId }).catch(() => []);
        if (info) await applyEgressInfo(info);
      }
    }
  } catch (e) {
    console.error("Dars yozuvini to'xtatishda xato:", e);
  }
}

/** LiveKit'dan kelgan egress holatini bazaga yozadi (webhook va so'rov orqali). */
export async function applyEgressInfo(info: EgressInfo) {
  const file = info.fileResults[0];
  const nsToDate = (ns: bigint) => (ns > BigInt(0) ? new Date(Number(ns / BigInt(1_000_000))) : null);

  let data: Parameters<typeof prisma.lessonRecording.update>[0]["data"];
  switch (info.status) {
    case EgressStatus.EGRESS_STARTING:
    case EgressStatus.EGRESS_ACTIVE:
      return;
    case EgressStatus.EGRESS_ENDING:
      data = { status: "PROCESSING" };
      break;
    default: {
      // COMPLETE, FAILED, ABORTED, LIMIT_REACHED — fayl yuklangan bo'lsa, ko'rish mumkin
      const hasFile = Boolean(file && file.size > BigInt(0));
      data = {
        status: hasFile ? "READY" : "FAILED",
        endedAt: nsToDate(info.endedAt) ?? new Date(),
        error: info.error || null,
        ...(file
          ? {
              fileUrl: file.location || null,
              size: file.size,
              duration: Math.round(Number(file.duration / BigInt(1_000_000)) / 1000),
            }
          : {}),
      };
    }
  }
  await prisma.lessonRecording.updateMany({ where: { egressId: info.egressId }, data });
}

let lastSync = 0;

/**
 * Webhook bo'lmasa ham "qayta ishlanmoqda" yozuvlar oxir-oqibat tayyor bo'lib ko'rinsin —
 * ro'yxat so'ralganda LiveKit'dan holatni so'raymiz (daqiqada bir martadan ko'p emas).
 */
export async function syncPendingRecordings() {
  const config = getRecordingConfig();
  const now = Date.now();
  if (!config || now - lastSync < 60_000) return;
  lastSync = now;
  try {
    const pending = await prisma.lessonRecording.findMany({
      where: { status: "PROCESSING" },
      select: { egressId: true, updatedAt: true },
      take: 20,
    });
    if (pending.length === 0) return;
    const client = egressClient(config);
    const work = Promise.all(
      pending.map(async (rec) => {
        const [info] = await client.listEgress({ egressId: rec.egressId });
        if (info) return applyEgressInfo(info);
        // LiveKit egress'ni bir kundan keyin ham bilmasa — yo'qolgan deb hisoblaymiz
        if (now - rec.updatedAt.getTime() > 24 * 60 * 60 * 1000) {
          await prisma.lessonRecording.updateMany({
            where: { egressId: rec.egressId },
            data: { status: "FAILED", error: "Egress topilmadi" },
          });
        }
      })
    );
    // LiveKit sekin javob bersa, ro'yxatni kutib qolmaymiz
    await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 4000))]);
  } catch (e) {
    console.error("Dars yozuvlari holatini yangilashda xato:", e);
  }
}

/**
 * Yozuvni ko'rish havolasi. Ochiq bucket/CDN bo'lsa — oddiy havola, aks holda
 * vaqtinchalik (standart 6 soat) imzolangan S3 havola: tarqatib yuborilsa ham tez eskiradi.
 */
export function recordingPlaybackUrl(fileKey: string, expiresSeconds = 6 * 60 * 60) {
  const config = getRecordingConfig();
  if (!config) return null;
  if (config.publicBaseUrl) {
    return `${config.publicBaseUrl}/${fileKey.split("/").map(encodeRfc3986).join("/")}`;
  }

  let origin: URL;
  let path: string;
  const encodedKey = fileKey.split("/").map(encodeRfc3986).join("/");
  if (config.endpoint) {
    const base = new URL(config.endpoint.includes("://") ? config.endpoint : `https://${config.endpoint}`);
    if (config.forcePathStyle) {
      origin = base;
      path = `/${encodeRfc3986(config.bucket)}/${encodedKey}`;
    } else {
      origin = new URL(`${base.protocol}//${config.bucket}.${base.host}`);
      path = `/${encodedKey}`;
    }
  } else if (config.forcePathStyle) {
    origin = new URL(`https://s3.${config.region}.amazonaws.com`);
    path = `/${encodeRfc3986(config.bucket)}/${encodedKey}`;
  } else {
    origin = new URL(`https://${config.bucket}.s3.${config.region}.amazonaws.com`);
    path = `/${encodedKey}`;
  }

  const query = presignS3Query({
    host: origin.host,
    path,
    region: config.region,
    accessKey: config.accessKey,
    secret: config.secret,
    expiresSeconds,
    date: new Date(),
  });
  return `${origin.protocol}//${origin.host}${path}?${query}`;
}

function encodeRfc3986(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** AWS SigV4 query imzosi (GET, faqat host sarlavhasi) — S3 SDK'siz. */
export function presignS3Query(opts: {
  host: string;
  path: string;
  region: string;
  accessKey: string;
  secret: string;
  expiresSeconds: number;
  date: Date;
}) {
  const amzDate = opts.date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${opts.region}/s3/aws4_request`;
  const params: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${opts.accessKey}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(opts.expiresSeconds),
    "X-Amz-SignedHeaders": "host",
  };
  const canonicalQuery = Object.keys(params)
    .sort()
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(params[k])}`)
    .join("&");
  const canonicalRequest = ["GET", opts.path, canonicalQuery, `host:${opts.host}`, "", "host", "UNSIGNED-PAYLOAD"].join(
    "\n"
  );
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const hmac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${opts.secret}`, day), opts.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  return `${canonicalQuery}&X-Amz-Signature=${signature}`;
}
