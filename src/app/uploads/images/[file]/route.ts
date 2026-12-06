import { NextRequest, NextResponse } from "next/server";
import { blobRedirect } from "@/lib/file-store";
import fs from "fs/promises";
import path from "path";
import { IMAGE_FILENAME_RE, IMAGE_TYPES, UPLOAD_DIR } from "@/lib/uploads";

/** Chatga yuklangan rasmlarni beradi. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!IMAGE_FILENAME_RE.test(file)) return new NextResponse(null, { status: 404 });
  const redirect = await blobRedirect(`images/${file}`);
  if (redirect) return redirect;
  try {
    const data = await fs.readFile(path.join(UPLOAD_DIR, "images", file));
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": IMAGE_TYPES[path.extname(file).toLowerCase()],
        "Content-Length": String(data.length),
        "Cache-Control": "private, max-age=604800, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
