import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { saveUpload, UploadError } from "@/lib/uploads";

/** CRM (ustoz/admin) chatiga rasm yoki audio yuklash. */
export async function POST(req: NextRequest) {
  const { error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Fayl yuklanmadi" }, { status: 400 });
    }
    const saved = await saveUpload(file);
    return NextResponse.json({ success: true, ...saved });
  } catch (err) {
    if (err instanceof UploadError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Staff chat upload error:", err);
    return NextResponse.json({ error: "Faylni yuklashda xatolik yuz berdi" }, { status: 500 });
  }
}
