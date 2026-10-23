import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { currentCenterId } from "@/lib/tenant";
import { normalizePbxDomain, PbxError, testPbx } from "@/lib/onlinepbx";

function webhookUrl(req: NextRequest, token: string | null) {
  if (!token) return null;
  const base = (process.env.PUBLIC_BASE_URL || req.nextUrl.origin).replace(/\/$/, "");
  return `${base}/api/v1/telephony/onlinepbx/${token}`;
}

const mask = (key: string | null) => (key ? `${key.slice(0, 4)}••••${key.slice(-4)}` : null);

async function state(req: NextRequest, centerId: string) {
  const s = await getCenterSettings(centerId);
  const staff = await systemPrisma.user.findMany({
    where: { centerId, isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } },
    select: { id: true, firstName: true, lastName: true, role: true, pbxExtension: true },
    orderBy: [{ role: "asc" }, { firstName: "asc" }],
  });
  return {
    connected: Boolean(s.pbxDomain && s.pbxApiKey),
    domain: s.pbxDomain,
    apiKey: mask(s.pbxApiKey),
    webhookUrl: webhookUrl(req, s.pbxWebhookToken),
    lastSyncAt: s.pbxLastSyncAt,
    defaultTrunk: s.pbxDefaultTrunk,
    wssUrl: s.pbxWssUrl,
    staff: staff.map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}`.trim(), role: u.role, extension: u.pbxExtension })),
  };
}

/** IP-telefoniya (OnlinePBX) holati: domen, webhook manzili va xodimlarning ichki raqamlari. */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  return NextResponse.json(await state(req, centerId));
}

/** Ulash: { domain, apiKey } — saqlashdan oldin OnlinePBX'da tekshiriladi. Javobda ATS ichki raqamlari. */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const domain = normalizePbxDomain(body.domain);
  if (!domain) return NextResponse.json({ error: "ATS domenini kiriting (masalan, markaz.onpbx.ru)" }, { status: 400 });
  const current = await getCenterSettings(centerId);
  const apiKey = typeof body.apiKey === "string" && body.apiKey.trim() ? body.apiKey.trim() : current.pbxApiKey;
  if (!apiKey) return NextResponse.json({ error: "API kalitini kiriting" }, { status: 400 });

  let extensions: { num: string; name: string }[];
  let sessionKey: string;
  try {
    ({ extensions, sessionKey } = await testPbx(domain, apiKey));
  } catch (e) {
    const msg = e instanceof PbxError ? e.message : "OnlinePBX bilan bog‘lanib bo‘lmadi";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  await systemPrisma.centerSettings.update({
    where: { centerId },
    data: {
      pbxDomain: domain,
      pbxApiKey: apiKey,
      pbxSessionKey: sessionKey,
      pbxWebhookToken: current.pbxWebhookToken ?? randomBytes(16).toString("hex"),
    },
  });
  await audit(session.userId, "UPDATE", "Telephony", centerId, { newValue: { domain } });
  return NextResponse.json({ ...(await state(req, centerId)), extensions });
}

/** { defaultTrunk?, wssUrl? } — chiquvchi qo‘ng‘iroqlar uchun standart raqam va softfon WSS manzili. */
export async function PATCH(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  await getCenterSettings(centerId);
  const body = await req.json().catch(() => ({}));
  const data: { pbxDefaultTrunk?: string | null; pbxWssUrl?: string | null } = {};
  if ("defaultTrunk" in body) {
    const t = typeof body.defaultTrunk === "string" ? body.defaultTrunk.trim() : "";
    if (t && !/^\d{1,8}$/.test(t)) return NextResponse.json({ error: "Trunk raqami noto‘g‘ri" }, { status: 400 });
    data.pbxDefaultTrunk = t || null;
  }
  if ("wssUrl" in body) {
    const u = typeof body.wssUrl === "string" ? body.wssUrl.trim() : "";
    if (u && !/^wss:\/\/[^\s/]+(:\d+)?(\/\S*)?$/i.test(u)) {
      return NextResponse.json({ error: "WSS manzil wss://host:port ko‘rinishida bo‘lishi kerak" }, { status: 400 });
    }
    data.pbxWssUrl = u || null;
  }
  await systemPrisma.centerSettings.update({ where: { centerId }, data });
  await audit(session.userId, "UPDATE", "Telephony", centerId, { newValue: data });
  return NextResponse.json(await state(req, centerId));
}

/** Uzish: kalitlar o‘chiriladi, qo‘ng‘iroqlar jurnali saqlanib qoladi. */
export async function DELETE(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  await getCenterSettings(centerId);
  await systemPrisma.centerSettings.update({
    where: { centerId },
    data: { pbxDomain: null, pbxApiKey: null, pbxSessionKey: null, pbxWebhookToken: null, pbxDefaultTrunk: null },
  });
  await audit(session.userId, "DELETE", "Telephony", centerId, {});
  return NextResponse.json(await state(req, centerId));
}
