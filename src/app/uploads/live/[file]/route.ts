import { NextRequest, NextResponse } from "next/server";
import { blobRedirect } from "@/lib/file-store";
import { createReadStream } from "fs";
import fs from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { UPLOAD_DIR } from "@/lib/uploads";
import { LIVE_FILENAME_RE, LIVE_MIME } from "@/lib/presentation";

/**
 * Taqdimot sahifalari va videolarini beradi. Video uchun Range so'rovlari qo'llanadi —
 * brauzer va telefon videoni to'liq yuklamasdan istalgan joydan o'ynata oladi.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!LIVE_FILENAME_RE.test(file)) return new NextResponse(null, { status: 404 });
  const redirect = await blobRedirect(`live/${file}`);
  if (redirect) return redirect;
  const fullPath = path.join(UPLOAD_DIR, "live", file);

  let size: number;
  try {
    size = (await fs.stat(fullPath)).size;
  } catch {
    return new NextResponse(null, { status: 404 });
  }

  const baseHeaders: Record<string, string> = {
    "Content-Type": LIVE_MIME[path.extname(file).toLowerCase()],
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=604800, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  };

  const range = req.headers.get("range");
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (match && (match[1] || match[2])) {
    let start = match[1] ? Number(match[1]) : size - Number(match[2]);
    let end = match[1] && match[2] ? Number(match[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) {
      return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    const stream = Readable.toWeb(createReadStream(fullPath, { start, end })) as ReadableStream;
    return new NextResponse(stream, {
      status: 206,
      headers: { ...baseHeaders, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }

  const stream = Readable.toWeb(createReadStream(fullPath)) as ReadableStream;
  return new NextResponse(stream, { headers: { ...baseHeaders, "Content-Length": String(size) } });
}
