import { NextRequest, NextResponse } from "next/server";
import { prisma, systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { currentCenterId } from "@/lib/tenant";
import { checkDataset, metaErrorText } from "@/lib/meta";
import { STAGE_EVENT, STAGE_LABEL } from "@/lib/meta-conversions";
import { openSecret, sealSecret } from "@/lib/secret-box";
import { ctxForCenter } from "@/lib/meta-settings";

/** Conversions API holati: sozlama, oxirgi 7 kunlik statistika va oxirgi hodisalar. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const since = new Date(Date.now() - 7 * 86_400_000);
  const [cfg, grouped, recent] = await Promise.all([
    prisma.metaConversionConfig.findFirst(),
    prisma.metaConversionEvent.groupBy({ by: ["status"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.metaConversionEvent.findMany({ orderBy: { createdAt: "desc" }, take: 12, include: { lead: { select: { name: true } } } }),
  ]);
  const count = (s: string) => grouped.find((g) => g.status === s)?._count._all ?? 0;
  return NextResponse.json({
    config: cfg
      ? {
          datasetId: cfg.datasetId,
          enabled: cfg.enabled,
          testEventCode: cfg.testEventCode,
          lastSentAt: cfg.lastSentAt,
          lastError: cfg.lastError,
          lastErrorAt: cfg.lastErrorAt,
        }
      : null,
    stages: Object.entries(STAGE_EVENT).map(([stage, event]) => ({ stage, event, label: STAGE_LABEL[stage as keyof typeof STAGE_LABEL] })),
    stats: { pending: count("PENDING"), sent: count("SENT"), failed: count("FAILED"), skipped: count("SKIPPED") },
    recent: recent.map((e) => ({
      id: e.id,
      lead: e.lead.name,
      stage: e.stage,
      label: STAGE_LABEL[e.stage],
      status: e.status,
      attempts: e.attempts,
      lastError: e.lastError,
      eventTime: e.eventTime,
      sentAt: e.sentAt,
    })),
  });
}

/** Saqlash: { datasetId, accessToken?, testEventCode?, enabled } — token Meta'da tekshiriladi. */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
  const datasetId = typeof body.datasetId === "string" ? body.datasetId.trim() : "";
  const tokenIn = typeof body.accessToken === "string" ? body.accessToken.trim() : "";
  const testEventCode = typeof body.testEventCode === "string" ? body.testEventCode.trim().slice(0, 40) || null : null;
  const enabled = body.enabled !== false;
  if (!/^\d{5,25}$/.test(datasetId)) return NextResponse.json({ error: "Dataset (Pixel) ID faqat raqamlardan iborat" }, { status: 400 });
  if (tokenIn && (tokenIn.length < 20 || tokenIn.length > 2000 || /\s/.test(tokenIn))) return NextResponse.json({ error: "Tokenni to‘liq nusxalab qo‘ying" }, { status: 400 });
  if (testEventCode && !/^[A-Za-z0-9_-]+$/.test(testEventCode)) return NextResponse.json({ error: "Test kodi noto‘g‘ri" }, { status: 400 });

  const existing = await systemPrisma.metaConversionConfig.findUnique({ where: { centerId } });
  if (!tokenIn && !existing) return NextResponse.json({ error: "Conversions API tokenini kiriting" }, { status: 400 });
  // Yangi token yoki boshqa dataset — Meta'da tekshiramiz
  if (tokenIn || existing?.datasetId !== datasetId) {
    const token = tokenIn || openSecret(existing!.accessToken);
    try {
      await checkDataset(datasetId, token, await ctxForCenter(centerId));
    } catch (e) {
      return NextResponse.json({ error: `Meta tekshiruvidan o‘tmadi: ${metaErrorText(e)}` }, { status: 400 });
    }
  }
  const data = {
    datasetId,
    testEventCode,
    enabled,
    ...(tokenIn ? { accessToken: sealSecret(tokenIn) } : {}),
    lastError: null,
    lastErrorAt: null,
  };
  await systemPrisma.metaConversionConfig.upsert({
    where: { centerId },
    create: { centerId, ...data, accessToken: sealSecret(tokenIn) },
    update: data,
  });
  await audit(session.userId, "META_CAPI_SAVE", "MetaConversionConfig", centerId, { newValue: { datasetId, enabled, testEventCode: Boolean(testEventCode), tokenChanged: Boolean(tokenIn) } });
  return NextResponse.json({ ok: true });
}

/** O‘chirish: sozlama va token o‘chiriladi, navbatdagi hodisalar yuborilmaydi. */
export async function DELETE() {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  await systemPrisma.$transaction([
    systemPrisma.metaConversionEvent.updateMany({ where: { centerId, status: { in: ["PENDING", "FAILED"] } }, data: { status: "SKIPPED", lastError: "Conversions API o‘chirildi" } }),
    systemPrisma.metaConversionConfig.deleteMany({ where: { centerId } }),
  ]);
  await audit(session.userId, "META_CAPI_DELETE", "MetaConversionConfig", centerId, {});
  return NextResponse.json({ ok: true });
}
