import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { saveUpload, UploadError, type UploadKind } from "@/lib/uploads";

/** O'quvchi chatiga ovozli xabar yoki rasm yuklash. */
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
    const kindParam = formData.get("kind");
    const kind: UploadKind | undefined =
      kindParam === "image" || kindParam === "audio" ? kindParam : undefined;

    const saved = await saveUpload(file, kind);
    return NextResponse.json({ success: true, ...saved });
  } catch (error) {
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Chat upload error:", error);
    return NextResponse.json({ error: "Faylni yuklashda xatolik yuz berdi" }, { status: 500 });
  }
}
