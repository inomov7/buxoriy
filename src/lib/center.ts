import { prisma } from "@/lib/db";

/** Markaz sozlamalari — yozuv bo'lmasa standart qiymatlar bilan yaratiladi. */
export async function getCenterSettings() {
  return prisma.centerSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
}
