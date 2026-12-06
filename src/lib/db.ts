import { PrismaClient } from "@prisma/client";
import type { ITXClientDenyList } from "@prisma/client/runtime/library";
import { currentCenterId, scopeArgs, setLookupClient, tenantFilter, ROOT_MODELS } from "@/lib/tenant";

const globalForPrisma = globalThis as unknown as {
  basePrisma: PrismaClient | undefined;
};

/**
 * Neon / Supabase pooler (PgBouncer, tranzaksiya rejimi) orqali ulanganda Prisma tayyorlangan so‘rovlarni
 * ishlatmasligi kerak — `pgbouncer=true` avtomatik qo‘shiladi (Vercel serverless uchun).
 */
function pooledUrl(): string | null {
  // Netlify DB (Neon) integratsiyasi manzilni NETLIFY_DATABASE_URL nomi bilan beradi
  const fromEnv = process.env.DATABASE_URL;
  const url = fromEnv || process.env.NETLIFY_DATABASE_URL;
  if (!url) return null;
  if (/[?&]pgbouncer=/.test(url) || !/-pooler\.|pooler\.supabase\.com|:6543\//.test(url)) return fromEnv ? null : url;
  return `${url}${url.includes("?") ? "&" : "?"}pgbouncer=true`;
}

/**
 * Cheklanmagan mijoz — faqat markazlar bo‘ylab ishlashi SHART bo‘lgan joylarda:
 * login (raqam bir nechta markazda bo‘lishi mumkin), Creator paneli, cron va webhooklar.
 */
export const systemPrisma = globalForPrisma.basePrisma ?? new PrismaClient(pooledUrl() ? { datasources: { db: { url: pooledUrl()! } } } : undefined);
if (process.env.NODE_ENV !== "production") globalForPrisma.basePrisma = systemPrisma;
setLookupClient(systemPrisma);

/**
 * Asosiy mijoz: har bir so‘rov joriy foydalanuvchining o‘quv markazi bilan avtomatik cheklanadi
 * (src/lib/tenant.ts). Markaz tokeni bo‘lmagan joyda (cron, ommaviy sahifa) cheklov yo‘q.
 */
export const prisma = systemPrisma.$extends({
  name: "tenant",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (!ROOT_MODELS.has(model) && !tenantFilter(model, "x")) return query(args);
        const centerId = await currentCenterId();
        if (!centerId) return query(args);
        return query(scopeArgs(model, operation, (args ?? {}) as Record<string, unknown>, centerId) as typeof args);
      },
    },
  },
});

/**
 * Aniq bir markaz bilan cheklangan mijoz — so‘rovdan tashqarida (cron, fon vazifalari) markaz bo‘yicha
 * hisob-kitob uchun: `prisma` bilan bir xil qoidalar, faqat markaz tokendan emas, argumentdan olinadi.
 */
export function centerPrisma(centerId: string) {
  return systemPrisma.$extends({
    name: "tenant",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!ROOT_MODELS.has(model) && !tenantFilter(model, "x")) return query(args);
          return query(scopeArgs(model, operation, (args ?? {}) as Record<string, unknown>, centerId) as typeof args);
        },
      },
    },
  });
}

/** `prisma` yoki `centerPrisma(...)` — markaz bo‘yicha cheklangan mijoz. */
export type ScopedClient = typeof prisma | ReturnType<typeof centerPrisma>;

/** Interaktiv tranzaksiya ichidagi mijoz (markaz cheklovi bilan). */
export type TxClient = Omit<typeof prisma, ITXClientDenyList>;

export default prisma;
