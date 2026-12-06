import type { Subscription } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";

/** Muzlatish uchun eng uzoq muddat (kun). */
export const MAX_FREEZE_DAYS = 90;

/**
 * Abonementni ochish: muzlatilgan kunlar tugash sanasiga qo‘shiladi.
 * Tizim kontekstida ham ishlaydi (avtomatik ochish — cron).
 */
export async function unfreezeSubscription(sub: Subscription, now = new Date()) {
  const frozenDays = sub.frozenAt ? Math.max(0, Math.round((now.getTime() - sub.frozenAt.getTime()) / 86_400_000)) : 0;
  const endDate = new Date(sub.endDate.getTime() + frozenDays * 86_400_000);
  const updated = await systemPrisma.subscription.update({
    where: { id: sub.id },
    data: { status: endDate >= now ? "ACTIVE" : "EXPIRED", endDate, frozenAt: null, frozenUntil: null, freezeReason: null },
  });
  return { updated, frozenDays };
}

/**
 * Muddati tugagan abonementlarni "tugagan" (EXPIRED) holatiga o‘tkazish. 2 kunlik kechikish bilan —
 * "abonement tugadi" eslatmasi (tugaganining ertasi) faol abonementlar ichidan topiladi.
 * Hisob-kitoblar baribir tugash sanasiga qaraydi; bu holat — ro‘yxatlarda "Faol" deb chiqmasligi uchun.
 */
export async function expireSubscriptions(now = new Date()) {
  const r = await systemPrisma.subscription.updateMany({
    where: { status: "ACTIVE", endDate: { lt: new Date(now.getTime() - 2 * 86_400_000) } },
    data: { status: "EXPIRED" },
  });
  return r.count;
}

/** Muddati kelgan muzlatishlarni ochish (eslatmalar tsiklidan). */
export async function autoUnfreeze(now = new Date()) {
  const due = await systemPrisma.subscription.findMany({
    where: { status: "FROZEN", frozenUntil: { lte: now } },
    include: { student: { select: { userId: true } }, course: { select: { name: true } } },
  });
  for (const s of due) {
    const { updated } = await unfreezeSubscription(s, now);
    await notifyUsers([s.student.userId], {
      type: "SUBSCRIPTION",
      title: "Abonement qayta faollashdi",
      body: `${s.course.name}: abonement ${updated.endDate.toLocaleDateString("ru-RU")} gacha.`,
      data: { screen: "payment" },
    }).catch(() => 0);
  }
  return due.length;
}
