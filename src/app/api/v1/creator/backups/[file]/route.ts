import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { authorize } from "@/lib/api-auth";
import { BACKUP_DIR, BACKUP_FILE_RE } from "@/lib/backup";

/** Zaxira faylini yuklab olish (faqat Creator). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const { file } = await params;
  if (!BACKUP_FILE_RE.test(file)) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  try {
    const data = await fs.readFile(path.join(BACKUP_DIR, file));
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${file}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  }
}
