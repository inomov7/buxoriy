import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { UploadError } from "@/lib/uploads";
import { SafeFetchError, safeFetch } from "@/lib/safe-fetch";
import { isOwnLiveUrl, readLiveCache, saveLiveVideoFromStream } from "@/lib/presentation";

type Params = { params: Promise<{ id: string }> };
const DOC_MAX_BYTES = 150 * 1024 * 1024;

async function load(id: string) {
  return prisma.libraryFile.findUnique({ where: { id }, select: { id: true, title: true, url: true, liveCache: true } });
}

/**
 * Hujjatning o'zi (PDF/rasm) — brauzer uni sahifalarga aylantirishi uchun.
 * Tashqi saytlar CORS ruxsat bermagani sababli server orqali beriladi.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const { error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const file = await load((await params).id);
  if (!file) return NextResponse.json({ error: "Material topilmadi" }, { status: 404 });

  try {
    const upstream = await safeFetch(file.url);
    const length = Number(upstream.headers.get("content-length") || 0);
    if (length > DOC_MAX_BYTES) return NextResponse.json({ error: "Fayl juda katta (150 MB dan ortiq)" }, { status: 413 });
    const type = upstream.headers.get("content-type") || "application/octet-stream";
    if (!/pdf|image\/|octet-stream/i.test(type)) {
      return NextResponse.json({ error: "Havola PDF yoki rasm faylga olib bormaydi" }, { status: 415 });
    }
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": type,
        ...(length ? { "Content-Length": String(length) } : {}),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof SafeFetchError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Materialni yuklab bo'lmadi — havola ishlamayapti" }, { status: 502 });
  }
}

/**
 * { action: "cache_pages", pages } — brauzerda tayyorlangan sahifalarni eslab qolish (keyingi safar darhol ochiladi)
 * { action: "import_video" }       — videoni serverga ko'chirib olish (o'quvchilar shu yerdan ko'radi)
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const file = await load((await params).id);
  if (!file) return NextResponse.json({ error: "Material topilmadi" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const cache = readLiveCache(file.liveCache);

  if (body.action === "cache_pages") {
    const pages = Array.isArray(body.pages) ? body.pages : [];
    if (pages.length === 0 || pages.length > 300 || !pages.every(isOwnLiveUrl)) {
      return NextResponse.json({ error: "Sahifalar noto'g'ri" }, { status: 400 });
    }
    await prisma.libraryFile.update({
      where: { id: file.id },
      data: { liveCache: { ...cache, pages } as unknown as Prisma.InputJsonValue },
    });
    return NextResponse.json({ success: true, pages });
  }

  if (body.action === "import_video") {
    if (cache.video) return NextResponse.json({ video: cache.video });
    try {
      const upstream = await safeFetch(file.url, 10 * 60_000);
      if (!upstream.body) throw new SafeFetchError("Bo'sh javob", 502);
      const saved = await saveLiveVideoFromStream(upstream.body);
      await prisma.libraryFile.update({
        where: { id: file.id },
        data: { liveCache: { ...cache, video: saved.url } as unknown as Prisma.InputJsonValue },
      });
      await audit(session.userId, "LIBRARY_VIDEO_IMPORT", "LibraryFile", file.id, { newValue: { size: saved.size } });
      return NextResponse.json({ video: saved.url });
    } catch (e) {
      if (e instanceof SafeFetchError || e instanceof UploadError) {
        return NextResponse.json({ error: e.message }, { status: e.status });
      }
      console.error("Library video import error:", e);
      return NextResponse.json({ error: "Videoni yuklab bo'lmadi — havola ishlamayapti" }, { status: 502 });
    }
  }

  return NextResponse.json({ error: "Noma'lum amal" }, { status: 400 });
}
