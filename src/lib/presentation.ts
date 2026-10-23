import path from "path";
import fs from "fs/promises";
import { createWriteStream } from "fs";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { UPLOAD_DIR, UploadError } from "@/lib/uploads";
import { findActiveVideoRoom } from "@/lib/livekit";

/**
 * Jonli darsda taqdimot: ustoz PDF/rasm/video yuklaydi, hamma qurilmalarda bir xil sahifa
 * va video holati ko'rinadi. Tez yangilanish LiveKit data xabari orqali, kech qo'shilganlar
 * uchun joriy holat bazada (LivePresentation) saqlanadi.
 */

export const LIVE_URL_PREFIX = "/uploads/live/";
export const LIVE_FILENAME_RE = /^(slide|video)_[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm)$/;
export const BLANK_SLIDE = "blank";

export const LIVE_MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

export const SLIDE_MAX_BYTES = 8 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 500 * 1024 * 1024;

export interface Stroke {
  /** Rang (#rrggbb) */
  c: string;
  /** Qalinlik — kenglikka nisbatan (0.001..0.05) */
  w: number;
  /** Nuqtalar: [x1, y1, x2, y2, ...] — 0..1 oralig'ida */
  p: number[];
}

export type PresentationState =
  | {
      kind: "slides";
      id: string;
      title: string;
      slides: string[];
      page: number;
      /** Sahifa raqami → chizmalar */
      strokes?: Record<string, Stroke[]>;
    }
  | {
      kind: "video";
      id: string;
      title: string;
      url: string;
      playing: boolean;
      /** Soniyalarda — `at` paytidagi holat */
      position: number;
      /** Server vaqti (ms) — o'ynayotgan videoning hozirgi joyini hisoblash uchun */
      at: number;
      duration?: number;
    };

export interface LibraryItem {
  id: string;
  kind: "slides" | "video";
  title: string;
  slides?: string[];
  url?: string;
  createdAt: number;
}

const isOwnLiveUrl = (url: unknown): url is string =>
  typeof url === "string" && url.startsWith(LIVE_URL_PREFIX) && LIVE_FILENAME_RE.test(url.slice(LIVE_URL_PREFIX.length));

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const cleanTitle = (t: unknown) =>
  (typeof t === "string" ? t : "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 120) || "Taqdimot";
const cleanId = (id: unknown) =>
  typeof id === "string" && /^[A-Za-z0-9_-]{6,64}$/.test(id) ? id : randomUUID();

function cleanStrokes(raw: unknown, pages: number): Record<string, Stroke[]> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, Stroke[]> = {};
  for (const [key, list] of Object.entries(raw as Record<string, unknown>)) {
    const page = Number(key);
    if (!Number.isInteger(page) || page < 0 || page >= pages || !Array.isArray(list)) continue;
    const strokes: Stroke[] = [];
    for (const s of list.slice(0, 300)) {
      if (!s || typeof s !== "object") continue;
      const { c, w, p } = s as Record<string, unknown>;
      if (typeof c !== "string" || !/^#[0-9a-fA-F]{6}$/.test(c) || !Array.isArray(p)) continue;
      const pts = p
        .slice(0, 4000)
        .map((v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(clamp01(v) * 10000) / 10000 : 0));
      if (pts.length < 2) continue;
      strokes.push({ c, w: Math.min(0.05, Math.max(0.001, Number(w) || 0.004)), p: pts });
    }
    if (strokes.length) out[String(page)] = strokes;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Mijozdan kelgan holatni tekshirib, xavfsiz ko'rinishga keltiradi. Noto'g'ri bo'lsa — xato matni. */
export function sanitizeState(raw: unknown): PresentationState | null | string {
  if (raw === null) return null;
  if (!raw || typeof raw !== "object") return "Noto'g'ri taqdimot holati";
  const s = raw as Record<string, unknown>;

  if (s.kind === "slides") {
    if (!Array.isArray(s.slides) || s.slides.length === 0 || s.slides.length > 300) {
      return "Sahifalar soni 1–300 oralig'ida bo'lishi kerak";
    }
    const slides = s.slides.filter((u) => u === BLANK_SLIDE || isOwnLiveUrl(u)) as string[];
    if (slides.length !== s.slides.length) return "Faqat shu tizimga yuklangan fayllar ko'rsatilishi mumkin";
    const page = Math.min(slides.length - 1, Math.max(0, Math.floor(Number(s.page) || 0)));
    return {
      kind: "slides",
      id: cleanId(s.id),
      title: cleanTitle(s.title),
      slides,
      page,
      strokes: cleanStrokes(s.strokes, slides.length),
    };
  }

  if (s.kind === "video") {
    if (!isOwnLiveUrl(s.url) || !/\.(mp4|webm)$/.test(s.url)) return "Video fayli topilmadi";
    const duration = Number(s.duration);
    return {
      kind: "video",
      id: cleanId(s.id),
      title: cleanTitle(s.title),
      url: s.url,
      playing: s.playing === true,
      position: Math.max(0, Number(s.position) || 0),
      // Vaqt belgisi serverda qo'yiladi — qurilmalar soatidagi farq ta'sir qilmasin
      at: Date.now(),
      ...(Number.isFinite(duration) && duration > 0 ? { duration } : {}),
    };
  }

  return "Noto'g'ri taqdimot turi";
}

/** Xona qaysi guruhga tegishli (guruh nomi/id yoki faol efir orqali). */
export async function roomGroupId(room: string): Promise<string | null> {
  const group = await prisma.group.findFirst({
    where: { OR: [{ name: room }, { id: room }] },
    select: { id: true },
  });
  if (group) return group.id;
  const active = await findActiveVideoRoom(room);
  if (active) return active.groupId;
  const any = await prisma.videoRoom.findFirst({ where: { livekitRoom: room }, select: { groupId: true } });
  return any?.groupId ?? null;
}

export async function getPresentation(room: string) {
  const row = await prisma.livePresentation.findFirst({ where: { room } });
  return {
    state: (row?.state as PresentationState | null) ?? null,
    library: (row?.library as unknown as LibraryItem[]) ?? [],
    serverNow: Date.now(),
  };
}

export async function savePresentation(room: string, state: PresentationState | null, userId: string) {
  const existing = await prisma.livePresentation.findFirst({ where: { room } });
  let library = ((existing?.library as unknown as LibraryItem[]) ?? []).filter(Boolean);
  if (state && !library.some((i) => i.id === state.id)) {
    const item: LibraryItem =
      state.kind === "slides"
        ? { id: state.id, kind: "slides", title: state.title, slides: state.slides, createdAt: Date.now() }
        : { id: state.id, kind: "video", title: state.title, url: state.url, createdAt: Date.now() };
    library = [item, ...library].slice(0, 15);
  }
  const stateJson = (state ?? null) as unknown as Prisma.InputJsonValue;
  const libraryJson = library as unknown as Prisma.InputJsonValue;
  // Xona nomi faqat markaz ichida unikal — yozuv markaz bo‘yicha topiladi
  if (existing) {
    await prisma.livePresentation.update({
      where: { id: existing.id },
      data: { state: state ? stateJson : (null as unknown as Prisma.InputJsonValue), library: libraryJson, updatedById: userId },
    });
  } else {
    await prisma.livePresentation.create({
      data: { room, state: state ? stateJson : undefined, library: libraryJson, updatedById: userId },
    });
  }
  return { state, library, serverNow: Date.now() };
}

// ---------- Fayl yuklash ----------

function sniff(head: Buffer): { ext: string; kind: "slide" | "video" } | null {
  if (head.length < 12) return null;
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { ext: ".jpg", kind: "slide" };
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: ".png", kind: "slide" };
  }
  if (head.toString("ascii", 0, 4) === "RIFF" && head.toString("ascii", 8, 12) === "WEBP") return { ext: ".webp", kind: "slide" };
  if (head.toString("ascii", 4, 8) === "ftyp") return { ext: ".mp4", kind: "video" };
  if (head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return { ext: ".webm", kind: "video" };
  return null;
}

/** Sahifa rasmi yoki videoni saqlaydi. Video katta bo'lishi mumkin — xotiraga to'liq yuklanmaydi. */
export async function saveLiveFile(file: File) {
  if (file.size === 0) throw new UploadError("Fayl bo'sh", 400);
  const head = Buffer.from(await file.slice(0, 16).arrayBuffer());
  const detected = sniff(head);
  if (!detected) {
    throw new UploadError("Faqat rasm (JPG, PNG, WEBP) yoki video (MP4, WEBM) qabul qilinadi", 415);
  }
  const max = detected.kind === "video" ? VIDEO_MAX_BYTES : SLIDE_MAX_BYTES;
  if (file.size > max) {
    throw new UploadError(`Fayl hajmi ${Math.round(max / 1024 / 1024)} MB dan oshmasligi kerak`, 413);
  }

  const filename = `${detected.kind}_${randomUUID()}${detected.ext}`;
  const dir = path.join(UPLOAD_DIR, "live");
  await fs.mkdir(dir, { recursive: true });
  const target = path.join(dir, filename);
  try {
    await pipeline(Readable.fromWeb(file.stream() as unknown as import("stream/web").ReadableStream), createWriteStream(target));
  } catch (e) {
    await fs.rm(target, { force: true });
    throw e;
  }
  return { url: `${LIVE_URL_PREFIX}${filename}`, kind: detected.kind, size: file.size };
}

/**
 * Tashqi manbadan (kutubxona havolasi) kelgan videoni oqim holida saqlaydi —
 * hajm chegarasi yozish davomida tekshiriladi, fayl turi birinchi baytlardan aniqlanadi.
 */
export async function saveLiveVideoFromStream(body: ReadableStream<Uint8Array>) {
  const dir = path.join(UPLOAD_DIR, "live");
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `tmp_${randomUUID()}`);
  let size = 0;
  let head = Buffer.alloc(0);
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > VIDEO_MAX_BYTES) {
        controller.error(new UploadError(`Video ${Math.round(VIDEO_MAX_BYTES / 1024 / 1024)} MB dan katta`, 413));
        return;
      }
      if (head.length < 16) head = Buffer.concat([head, Buffer.from(chunk.subarray(0, 16))]);
      controller.enqueue(chunk);
    },
  });
  try {
    await pipeline(
      Readable.fromWeb(body.pipeThrough(counter) as unknown as import("stream/web").ReadableStream),
      createWriteStream(tmp)
    );
    const detected = sniff(head);
    if (!detected || detected.kind !== "video") throw new UploadError("Havoladagi fayl MP4/WEBM video emas", 415);
    const filename = `video_${randomUUID()}${detected.ext}`;
    await fs.rename(tmp, path.join(dir, filename));
    return { url: `${LIVE_URL_PREFIX}${filename}`, size };
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
}

export interface LibraryLiveCache {
  pages?: string[];
  video?: string;
}

export function readLiveCache(raw: unknown): LibraryLiveCache {
  if (!raw || typeof raw !== "object") return {};
  const c = raw as Record<string, unknown>;
  return {
    pages: Array.isArray(c.pages) && c.pages.every(isOwnLiveUrl) ? (c.pages as string[]) : undefined,
    video: isOwnLiveUrl(c.video) ? c.video : undefined,
  };
}

export { isOwnLiveUrl };
