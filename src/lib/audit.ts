import { headers } from "next/headers";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

/**
 * Faoliyat tarixiga yozuv. Hech qachon asosiy amalni buzmaydi (xato bo'lsa faqat log).
 * action: "PAYMENT_CREATE", "LOGIN", "STUDENT_CREATE" ...
 */
export async function audit(
  userId: string | null | undefined,
  action: string,
  entity: string,
  entityId: string,
  details?: { oldValue?: unknown; newValue?: unknown }
) {
  if (!userId) return;
  try {
    let ip: string | null = null;
    let userAgent: string | null = null;
    try {
      const h = await headers();
      ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip");
      userAgent = h.get("user-agent")?.slice(0, 300) ?? null;
    } catch {
      // so'rov kontekstidan tashqarida chaqirilgan
    }
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        entity,
        entityId,
        oldValue: (details?.oldValue ?? undefined) as Prisma.InputJsonValue | undefined,
        newValue: (details?.newValue ?? undefined) as Prisma.InputJsonValue | undefined,
        ip,
        userAgent,
      },
    });
  } catch (e) {
    console.error("Audit yozishda xato:", e);
  }
}
