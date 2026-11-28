import { randomBytes } from "crypto";
import type { MetaPage, MetaSettings } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { metaAppConfig, type MetaApp, type MetaCtx } from "@/lib/meta";
import { openSecret } from "@/lib/secret-box";

/**
 * Markazning Meta kalitlari (Sozlamalar → API havolalari va kalitlar):
 * o‘z Facebook ilovasi (App ID/Secret), webhook verify token, Graph versiyasi, reklama hisobi.
 * Markaz o‘z ilovasini kiritmagan bo‘lsa — platforma (.env) ilovasi ishlatiladi.
 */
export async function getMetaSettings(centerId: string): Promise<MetaSettings> {
  const existing = await systemPrisma.metaSettings.findUnique({ where: { centerId } });
  if (existing) return existing;
  return systemPrisma.metaSettings.upsert({
    where: { centerId },
    update: {},
    create: { centerId, verifyToken: randomBytes(16).toString("hex"), webhookToken: randomBytes(20).toString("hex") },
  });
}

function centerApp(s: MetaSettings | null): MetaApp | null {
  if (!s?.appId || !s.appSecret) return null;
  try {
    return { appId: s.appId, appSecret: openSecret(s.appSecret), source: "center" };
  } catch {
    return null;
  }
}

/** Ulash uchun ilova: markazniki → platformaniki → yo‘q. */
export async function resolveMetaApp(centerId: string): Promise<MetaApp | null> {
  const s = await systemPrisma.metaSettings.findUnique({ where: { centerId } });
  return centerApp(s) ?? metaAppConfig();
}

/** Markaz bo‘yicha so‘rov konteksti (Graph versiyasi; appsecret_proof yo‘q — begona tokenlar uchun ham xavfsiz). */
export async function ctxForCenter(centerId: string | null | undefined): Promise<MetaCtx> {
  if (!centerId) return {};
  const s = await systemPrisma.metaSettings.findUnique({ where: { centerId }, select: { graphVersion: true } });
  return { version: s?.graphVersion ?? undefined };
}

/** Sahifa tokeni uchun kontekst: OAuth orqali ulangan bo‘lsa — o‘sha ilova siri bilan appsecret_proof. */
export async function ctxForPage(page: Pick<MetaPage, "centerId" | "connectedVia" | "appId">): Promise<MetaCtx> {
  const s = page.centerId ? await systemPrisma.metaSettings.findUnique({ where: { centerId: page.centerId } }) : null;
  const ctx: MetaCtx = { version: s?.graphVersion ?? undefined };
  if (page.connectedVia !== "oauth" || !page.appId) return ctx;
  const app = [centerApp(s), metaAppConfig()].find((a) => a?.appId === page.appId);
  return app ? { ...ctx, appSecret: app.appSecret } : ctx;
}
