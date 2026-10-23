import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { getPbxConfig, PbxError, recordingUrl } from "@/lib/onlinepbx";

/**
 * Suhbat yozuvi (mp3). Fayl ATS'da saqlanadi — CRM vaqtinchalik havolani olib, oqim sifatida uzatadi
 * (havola brauzerga berilmaydi, ruxsat CRM'da tekshiriladi).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  const call = await prisma.phoneCall.findUnique({ where: { id }, select: { uuid: true } });
  if (!call) return NextResponse.json({ error: "Qo‘ng‘iroq topilmadi" }, { status: 404 });

  const centerId = await currentCenterId();
  const cfg = centerId ? await getPbxConfig(centerId) : null;
  if (!cfg) return NextResponse.json({ error: "IP-telefoniya ulanmagan" }, { status: 400 });

  try {
    const url = await recordingUrl(cfg, call.uuid);
    const upstream = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!upstream.ok || !upstream.body) return NextResponse.json({ error: "Yozuvni yuklab bo‘lmadi" }, { status: 502 });
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "audio/mpeg",
        ...(upstream.headers.get("content-length") ? { "Content-Length": upstream.headers.get("content-length")! } : {}),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof PbxError ? e.message : "Yozuvni yuklab bo‘lmadi" }, { status: 502 });
  }
}
