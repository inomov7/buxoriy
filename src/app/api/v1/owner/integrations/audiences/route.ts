import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { currentCenterId } from "@/lib/tenant";
import { metaErrorText } from "@/lib/meta";
import { AUDIENCE_KINDS, AudienceError, audiencePhones, createLookalike, enableAudience, isAudienceKind, removeAudience, syncAudience } from "@/lib/meta-audiences";

/** Reklama auditoriyalari holati: qaysilari yaratilgan, nechta raqam, oxirgi yangilanish va xatolar. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const [ms, rows] = await Promise.all([
    systemPrisma.metaSettings.findUnique({ where: { centerId }, select: { adAccountId: true, adsToken: true } }),
    systemPrisma.metaAudience.findMany({ where: { centerId }, orderBy: { createdAt: "asc" } }),
  ]);
  const counts = Object.fromEntries(
    await Promise.all(Object.keys(AUDIENCE_KINDS).map(async (k) => [k, (await audiencePhones(centerId, k as keyof typeof AUDIENCE_KINDS)).length] as const))
  );
  return NextResponse.json({
    configured: Boolean(ms?.adAccountId && ms.adsToken),
    adAccountId: ms?.adAccountId ?? null,
    kinds: Object.entries(AUDIENCE_KINDS).map(([kind, m]) => ({ kind, ...m, available: counts[kind] ?? 0 })),
    audiences: rows.map((r) => ({
      kind: r.kind,
      audienceId: r.audienceId,
      name: r.name,
      uploaded: r.uploaded,
      approxCount: r.approxCount,
      ratio: r.ratio,
      country: r.country,
      lastSyncAt: r.lastSyncAt,
      lastError: r.lastError,
    })),
  });
}

/** { action: "enable" | "sync" | "remove", kind } | { action: "lookalike", country, ratio } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { action?: string; kind?: string; country?: string; ratio?: number; inMeta?: boolean } | null;
  try {
    if (body?.action === "lookalike") {
      const row = await createLookalike(centerId, String(body.country ?? "UZ").toUpperCase(), Number(body.ratio ?? 0.01));
      await audit(session.userId, "META_AUDIENCE_LOOKALIKE", "MetaAudience", row.id, { newValue: { country: row.country, ratio: row.ratio } });
      return NextResponse.json({ ok: true });
    }
    if (body?.action === "remove" && (isAudienceKind(body.kind) || body.kind === "lookalike")) {
      await removeAudience(centerId, body.kind, body.inMeta === true);
      await audit(session.userId, "META_AUDIENCE_REMOVE", "MetaAudience", body.kind, { newValue: { inMeta: body.inMeta === true } });
      return NextResponse.json({ ok: true });
    }
    if (!isAudienceKind(body?.kind)) return NextResponse.json({ error: "Auditoriya turi noto‘g‘ri" }, { status: 400 });
    if (body.action === "enable") {
      const row = await enableAudience(centerId, body.kind);
      await audit(session.userId, "META_AUDIENCE_ENABLE", "MetaAudience", row.id, { newValue: { kind: body.kind } });
      return NextResponse.json({ ok: true, uploaded: row.uploaded, error: row.lastError });
    }
    if (body.action === "sync") {
      const row = await systemPrisma.metaAudience.findUnique({ where: { centerId_kind: { centerId, kind: body.kind } } });
      if (!row) return NextResponse.json({ error: "Auditoriya hali yaratilmagan" }, { status: 404 });
      const r = await syncAudience(row);
      return NextResponse.json({ ok: true, uploaded: r.uploaded });
    }
    return NextResponse.json({ error: "Amal noto‘g‘ri" }, { status: 400 });
  } catch (e) {
    if (e instanceof AudienceError) return NextResponse.json({ error: e.message }, { status: 400 });
    return NextResponse.json({ error: metaErrorText(e) }, { status: 502 });
  }
}
