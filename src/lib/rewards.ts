import { prisma } from "@/lib/db";

/**
 * O'quvchining eng oxirgi abonementini `days` kunga uzaytiradi (tugagan bo'lsa — bugundan).
 * Abonement bo'lmasa null qaytaradi (mukofotni markaz qo'lda beradi).
 */
export async function extendLatestSubscription(studentId: string, days: number) {
  const sub = await prisma.subscription.findFirst({ where: { studentId }, orderBy: { endDate: "desc" } });
  if (!sub) return null;
  const base = sub.endDate > new Date() ? sub.endDate : new Date();
  const endDate = new Date(base.getTime() + days * 86_400_000);
  await prisma.subscription.update({ where: { id: sub.id }, data: { endDate, status: "ACTIVE" } });
  return endDate.toISOString();
}
