import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { AUDIO_MAX_BYTES, AUDIO_TYPES, AUDIO_URL_PREFIX, UPLOAD_DIR } from "@/lib/uploads";

export async function POST(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Fayl yuklanmadi" }, { status: 400 });
    }

    if (file.size === 0 || file.size > AUDIO_MAX_BYTES) {
      return NextResponse.json(
        { error: "Audio fayl hajmi 10 MB dan oshmasligi kerak" },
        { status: 413 }
      );
    }

    // Kengaytma faqat oq ro'yxatdan — boshqa turdagi fayl (html, svg...) qabul qilinmaydi
    const ext = (path.extname(file.name) || ".m4a").toLowerCase();
    if (!AUDIO_TYPES[ext]) {
      return NextResponse.json({ error: "Faqat audio fayllar qabul qilinadi" }, { status: 415 });
    }
    if (file.type && !file.type.startsWith("audio/") && file.type !== "application/octet-stream") {
      return NextResponse.json({ error: "Faqat audio fayllar qabul qilinadi" }, { status: 415 });
    }

    const uploadsDir = path.join(UPLOAD_DIR, "audio");
    await fs.mkdir(uploadsDir, { recursive: true });

    const filename = `voice_${randomUUID()}${ext}`;
    await fs.writeFile(path.join(uploadsDir, filename), Buffer.from(await file.arrayBuffer()));

    return NextResponse.json({
      success: true,
      url: `${AUDIO_URL_PREFIX}${filename}`,
      filename,
      size: file.size,
    });
  } catch (error) {
    console.error("Chat upload error:", error);
    return NextResponse.json(
      { error: "Audio faylni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
