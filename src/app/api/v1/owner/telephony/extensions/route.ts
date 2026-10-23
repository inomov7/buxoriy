import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { getPbxConfig, listExtensions, listTrunks, PbxError } from "@/lib/onlinepbx";

/** ATS'dagi ichki raqamlar (xodimga biriktirish uchun) va tashqi raqamlar (trunklar). */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  const cfg = centerId ? await getPbxConfig(centerId) : null;
  if (!cfg) return NextResponse.json({ error: "IP-telefoniya ulanmagan" }, { status: 400 });
  try {
    const [extensions, trunks] = await Promise.all([listExtensions(cfg), listTrunks(cfg).catch(() => [])]);
    return NextResponse.json({ extensions, trunks });
  } catch (e) {
    return NextResponse.json({ error: e instanceof PbxError ? e.message : "OnlinePBX xatosi" }, { status: 502 });
  }
}

/** { userId, extension } — xodimga ichki raqam biriktirish (null — olib tashlash). */
export async function PUT(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });

  const { userId, extension } = await req.json().catch(() => ({}));
  const ext = typeof extension === "string" && extension.trim() ? extension.trim() : null;
  if (ext && !/^\d{2,5}$/.test(ext)) return NextResponse.json({ error: "Ichki raqam 2–5 ta raqamdan iborat bo‘ladi" }, { status: 400 });

  const user = await systemPrisma.user.findFirst({
    where: { id: String(userId ?? ""), centerId, role: { in: ["OWNER", "CALL_CENTER"] } },
    select: { id: true },
  });
  if (!user) return NextResponse.json({ error: "Xodim topilmadi" }, { status: 404 });
  if (ext) {
    const taken = await systemPrisma.user.findFirst({ where: { centerId, pbxExtension: ext, id: { not: user.id } }, select: { firstName: true } });
    if (taken) return NextResponse.json({ error: `${ext} raqami ${taken.firstName}ga biriktirilgan` }, { status: 409 });
  }
  await systemPrisma.user.update({ where: { id: user.id }, data: { pbxExtension: ext } });
  return NextResponse.json({ userId: user.id, extension: ext });
}
