import { PrismaClient } from "@prisma/client";
import type { ITXClientDenyList } from "@prisma/client/runtime/library";
import { currentCenterId, scopeArgs, setLookupClient, tenantFilter, ROOT_MODELS } from "@/lib/tenant";

const globalForPrisma = globalThis as unknown as {
  basePrisma: PrismaClient | undefined;
};

/**
 * Cheklanmagan mijoz — faqat markazlar bo‘ylab ishlashi SHART bo‘lgan joylarda:
 * login (raqam bir nechta markazda bo‘lishi mumkin), Creator paneli, cron va webhooklar.
 */
export const systemPrisma = globalForPrisma.basePrisma ?? new PrismaClient();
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

/** Interaktiv tranzaksiya ichidagi mijoz (markaz cheklovi bilan). */
export type TxClient = Omit<typeof prisma, ITXClientDenyList>;

export default prisma;
