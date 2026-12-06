import path from "path";
import fs from "fs/promises";
import { NextResponse } from "next/server";
import { del, head, put } from "@vercel/blob";
import { getStore } from "@netlify/blobs";
import { isNetlify, isServerless } from "@/lib/runtime";

/**
 * Yuklangan fayllar ombori:
 *  - BLOB_READ_WRITE_TOKEN bor — Vercel Blob (Vercel yoki istalgan joyda);
 *  - Netlify — Netlify Blobs (sozlash shart emas);
 *  - aks holda (VPS / Docker) — UPLOAD_DIR diski.
 * Serverless'da diskka saqlab bo‘lmaydi — fayl keyingi so‘rovda yo‘qoladi.
 * URL'lar ikkala holatda bir xil (/uploads/<papka>/<fayl>) — bazadagi havolalar o‘zgarmaydi.
 * Blob rejimida /uploads/... manzili Blob CDN'ga yo‘naltiradi (katta fayl funksiya orqali o‘tmaydi).
 */

export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "uploads");

export const blobStorageEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

/** Serverless funksiyaga (Vercel ~4.5 MB, Netlify ~6 MB) bitta so‘rovda kattaroq fayl kelmaydi. */
export const VERCEL_BODY_LIMIT = 4 * 1024 * 1024;
export const onVercel = isServerless;

const netlifyStorageEnabled = () => !blobStorageEnabled() && isNetlify();
const netlifyStore = () => getStore("crm-uploads");

async function toArrayBuffer(data: Buffer | ReadableStream<Uint8Array>): Promise<ArrayBuffer> {
  if (Buffer.isBuffer(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  return new Response(data).arrayBuffer();
}

const blobKey = (key: string) => `uploads/${key}`;

/** key: "images/img_x.jpg", "audio/voice_x.m4a", "live/slide_x.png" */
export async function storeFile(key: string, data: Buffer | ReadableStream<Uint8Array>, contentType: string) {
  if (blobStorageEnabled()) {
    await put(blobKey(key), data, { access: "public", addRandomSuffix: false, contentType, cacheControlMaxAge: 31_536_000 });
    return;
  }
  if (netlifyStorageEnabled()) {
    await netlifyStore().set(key, await toArrayBuffer(data), { metadata: { contentType } });
    return;
  }
  const target = path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, key);
  await fs.mkdir(path.dirname(target), { recursive: true });
  if (Buffer.isBuffer(data)) {
    await fs.writeFile(/*turbopackIgnore: true*/ target, data);
    return;
  }
  const { createWriteStream } = await import("fs");
  const { Readable } = await import("stream");
  const { pipeline } = await import("stream/promises");
  try {
    await pipeline(Readable.fromWeb(data as unknown as import("stream/web").ReadableStream), createWriteStream(/*turbopackIgnore: true*/ target));
  } catch (e) {
    await fs.rm(/*turbopackIgnore: true*/ target, { force: true });
    throw e;
  }
}

export async function removeFile(key: string) {
  if (blobStorageEnabled()) {
    await del(blobKey(key)).catch(() => undefined);
    return;
  }
  if (netlifyStorageEnabled()) {
    await netlifyStore().delete(key).catch(() => undefined);
    return;
  }
  await fs.rm(/*turbopackIgnore: true*/ path.join(UPLOAD_DIR, key), { force: true });
}

/**
 * Tashqi omborda bo‘lsa — javob: Vercel Blob — CDN manziliga yo‘naltirish, Netlify Blobs — fayl o‘zi.
 * Disk rejimida null (route o‘zi diskdan beradi).
 */
export async function blobRedirect(key: string): Promise<NextResponse | null> {
  if (netlifyStorageEnabled()) {
    const r = await netlifyStore().getWithMetadata(key, { type: "arrayBuffer" }).catch(() => null);
    if (!r) return new NextResponse(null, { status: 404 });
    return new NextResponse(new Uint8Array(r.data), {
      headers: {
        "Content-Type": String(r.metadata?.contentType ?? "application/octet-stream"),
        "Cache-Control": "public, max-age=604800, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  if (!blobStorageEnabled()) return null;
  try {
    const meta = await head(blobKey(key));
    return NextResponse.redirect(meta.url, { status: 302, headers: { "Cache-Control": "public, max-age=86400" } });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
