import { NextRequest, NextResponse } from "next/server";
import { blobRedirect } from "@/lib/file-store";
import fs from "fs/promises";
import path from "path";
import { AUDIO_FILENAME_RE, AUDIO_TYPES, LEGACY_UPLOAD_DIR, UPLOAD_DIR } from "@/lib/uploads";

async function readAudio(file: string): Promise<Buffer | null> {
  for (const dir of [UPLOAD_DIR, LEGACY_UPLOAD_DIR]) {
    try {
      return await fs.readFile(path.join(dir, "audio", file));
    } catch {
      // keyingi papkani tekshiramiz
    }
  }
  return null;
}

/** Yuklangan ovozli xabarlarni beradi (iOS AVPlayer uchun Range so'rovlari bilan). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!AUDIO_FILENAME_RE.test(file)) {
    return new NextResponse(null, { status: 404 });
  }
  const redirect = await blobRedirect(`audio/${file}`);
  if (redirect) return redirect;

  const data = await readAudio(file);
  if (!data) return new NextResponse(null, { status: 404 });

  const headers: Record<string, string> = {
    "Content-Type": AUDIO_TYPES[path.extname(file).toLowerCase()],
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=86400",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  };

  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range) {
    const total = data.length;
    let start = range[1] ? Number(range[1]) : total - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : total - 1;
    start = Math.max(0, start);
    end = Math.min(end, total - 1);
    if (Number.isNaN(start) || Number.isNaN(end) || start > end) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${total}` },
      });
    }
    return new NextResponse(new Uint8Array(data.subarray(start, end + 1)), {
      status: 206,
      headers: {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": String(end - start + 1),
      },
    });
  }

  return new NextResponse(new Uint8Array(data), {
    headers: { ...headers, "Content-Length": String(data.length) },
  });
}
