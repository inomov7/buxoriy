import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { currentCenterId } from "@/lib/tenant";
import { saveUpload, UploadError } from "@/lib/uploads";
import { isHexColor } from "@/lib/brand";

/** Markaz brendi: { name, logoUrl, brandColor }. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  const center = centerId
    ? await systemPrisma.center.findUnique({ where: { id: centerId }, select: { name: true, code: true, logoUrl: true, brandColor: true } })
    : null;
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  return NextResponse.json(center);
}

/**
 * multipart: logo (rasm) va/yoki brandColor; JSON: { brandColor?, removeLogo? }.
 * Logotip CRM sarlavhasida va o‘quvchilar ilovasida ko‘rinadi.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });

  const data: { logoUrl?: string | null; brandColor?: string | null } = {};
  try {
    if (req.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await req.formData();
      const logo = form.get("logo");
      if (logo instanceof File && logo.size > 0) {
        if (logo.size > 2 * 1024 * 1024) return NextResponse.json({ error: "Logotip 2 MB dan oshmasin" }, { status: 413 });
        data.logoUrl = (await saveUpload(logo, "image")).url;
      }
      const color = form.get("brandColor");
      if (isHexColor(color)) data.brandColor = color.toUpperCase();
    } else {
      const body = await req.json().catch(() => ({}));
      if (body.brandColor === null) data.brandColor = null;
      else if (isHexColor(body.brandColor)) data.brandColor = body.brandColor.toUpperCase();
      if (body.removeLogo === true) data.logoUrl = null;
    }
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  if (Object.keys(data).length === 0) return NextResponse.json({ error: "O‘zgarish yo‘q" }, { status: 400 });
  const center = await systemPrisma.center.update({
    where: { id: centerId },
    data,
    select: { name: true, logoUrl: true, brandColor: true },
  });
  await audit(session.userId, "BRANDING_UPDATE", "Center", centerId, { newValue: data });
  return NextResponse.json(center);
}
