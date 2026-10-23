import { systemPrisma } from "@/lib/db";
import { currentCenterId, DEFAULT_CENTER_ID } from "@/lib/tenant";

/**
 * Markaz sozlamalari — har bir o‘quv markazining o‘z yozuvi, yo‘q bo‘lsa standart qiymatlar bilan yaratiladi.
 * `centerId` berilmasa — joriy so‘rovning markazi (tizim kontekstida — asosiy markaz).
 */
export async function getCenterSettings(centerId?: string | null) {
  const id = (centerId === undefined ? await currentCenterId() : centerId) ?? DEFAULT_CENTER_ID;
  const existing = await systemPrisma.centerSettings.findUnique({ where: { centerId: id } });
  if (existing) return existing;
  const center = await systemPrisma.center.findUnique({ where: { id }, select: { name: true, phone: true } });
  return systemPrisma.centerSettings.upsert({
    where: { centerId: id },
    update: {},
    create: { centerId: id, ...(center ? { centerName: center.name, phone: center.phone } : {}) },
  });
}
