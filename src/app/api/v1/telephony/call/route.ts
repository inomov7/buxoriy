import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { getPbxConfig, originateCall, PbxError } from "@/lib/onlinepbx";
import { getCenterSettings } from "@/lib/center";
import { applyCallEvent, normalizeCallerPhone } from "@/lib/telephony";

/**
 * "Qo‘ng‘iroq qilish" (click-to-call): { phone, trunk? } — avval xodimning ichki raqami jiringlaydi,
 * go‘shakni ko‘targach ATS mijoz raqamini teradi.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  const cfg = centerId ? await getPbxConfig(centerId) : null;
  if (!centerId || !cfg) return NextResponse.json({ error: "IP-telefoniya ulanmagan" }, { status: 400 });

  const { phone, trunk } = await req.json().catch(() => ({}));
  const target = normalizeCallerPhone(typeof phone === "string" ? phone : "");
  if (!target) return NextResponse.json({ error: "Telefon raqami noto‘g‘ri" }, { status: 400 });

  const me = await systemPrisma.user.findUnique({ where: { id: session.userId }, select: { pbxExtension: true } });
  if (!me?.pbxExtension) {
    return NextResponse.json({ error: "Sizga ichki raqam biriktirilmagan — Sozlamalar → IP-telefoniya" }, { status: 400 });
  }

  try {
    // Chiquvchi raqam: tanlangani yoki markaz standarti
    const gate = typeof trunk === "string" && /^\d{1,8}$/.test(trunk) ? trunk : (await getCenterSettings(centerId)).pbxDefaultTrunk;
    const uuid = await originateCall(cfg, me.pbxExtension, target, gate);
    // Jurnalda darhol ko‘rinsin; tafsilotlar webhook va ATS tarixidan to‘ldiriladi
    const call = uuid
      ? await applyCallEvent(centerId, { uuid, kind: "start", direction: "OUTBOUND", caller: me.pbxExtension, callee: target, date: new Date() })
      : null;
    return NextResponse.json({ ok: true, uuid, callId: call?.id ?? null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof PbxError ? e.message : "Qo‘ng‘iroq qilib bo‘lmadi" }, { status: 502 });
  }
}
