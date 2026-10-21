import { NextRequest, NextResponse } from "next/server";
import { authorize, canAccessGroup, forbidden } from "@/lib/api-auth";
import { UploadError } from "@/lib/uploads";
import { roomGroupId, saveLiveFile } from "@/lib/presentation";

/**
 * Taqdimot fayli: PDF sahifasi (brauzerda rasmga aylantirilgan), rasm yoki video.
 * multipart: file, room
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const room = form?.get("room");
  if (!(file instanceof File) || typeof room !== "string" || !room.trim()) {
    return NextResponse.json({ error: "Fayl va xona ko'rsatilishi shart" }, { status: 400 });
  }

  const groupId = await roomGroupId(room.trim());
  if (!groupId) return NextResponse.json({ error: "Xona topilmadi" }, { status: 404 });
  if (!(await canAccessGroup(session, groupId))) return forbidden();

  try {
    return NextResponse.json(await saveLiveFile(file), { status: 201 });
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("Live file upload error:", e);
    return NextResponse.json({ error: "Faylni saqlab bo'lmadi" }, { status: 500 });
  }
}
