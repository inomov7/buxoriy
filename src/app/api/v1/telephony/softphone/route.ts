import { NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { getCenterSettings } from "@/lib/center";
import { getPbxConfig, getWebrtc, listTrunks, PbxError, webrtcSocketUrl } from "@/lib/onlinepbx";

/**
 * Brauzer softfoni uchun: xodimning ichki raqami, uning WebRTC (SIP over WSS) login/paroli va chiquvchi raqamlar.
 * Parol faqat shu xodimning o‘ziga, avtorizatsiyalangan so‘rovda beriladi va keshlanmaydi.
 */
export async function GET() {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  const cfg = centerId ? await getPbxConfig(centerId) : null;
  if (!centerId || !cfg) return NextResponse.json({ enabled: false }, { headers: { "Cache-Control": "no-store" } });

  const me = await systemPrisma.user.findUnique({ where: { id: session.userId }, select: { pbxExtension: true } });
  if (!me?.pbxExtension) {
    return NextResponse.json({ enabled: true, extension: null, reason: "Sizga ichki raqam biriktirilmagan" }, { headers: { "Cache-Control": "no-store" } });
  }
  const settings = await getCenterSettings(centerId);
  try {
    const [webrtc, trunks] = await Promise.all([getWebrtc(cfg, me.pbxExtension), listTrunks(cfg).catch(() => [])]);
    if (!webrtc) {
      return NextResponse.json(
        { enabled: true, extension: me.pbxExtension, reason: "ATS bu ichki raqam uchun WebRTC ma'lumotini bermadi — OnlinePBX'da WebRTC yoqilganini tekshiring", trunks, defaultTrunk: settings.pbxDefaultTrunk },
        { headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      {
        enabled: true,
        extension: me.pbxExtension,
        sip: {
          wsUrl: webrtcSocketUrl(webrtc.host, settings.pbxWssUrl),
          uri: `sip:${webrtc.user}@${cfg.domain}`,
          user: webrtc.user,
          password: webrtc.password,
          domain: cfg.domain,
        },
        trunks,
        defaultTrunk: settings.pbxDefaultTrunk,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    return NextResponse.json({ enabled: true, extension: me.pbxExtension, reason: e instanceof PbxError ? e.message : "OnlinePBX xatosi" }, { status: 502 });
  }
}
