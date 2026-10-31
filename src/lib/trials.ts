import { systemPrisma } from "@/lib/db";
import { logCenterEvent } from "@/lib/center-billing";
import { notifyUsers } from "@/lib/notify";
import { invalidateCenterStatus } from "@/lib/tenant";

/** O‘zi ro‘yxatdan o‘tgan markaz uchun bepul sinov (kun). */
export const TRIAL_DAYS = 14;

async function once(key: string) {
  try {
    await systemPrisma.reminderLog.create({ data: { key } });
    return true;
  } catch {
    return false;
  }
}

/**
 * Sinov muddati: 3 va 1 kun qolganda super adminlarga eslatma; muddat o‘tib to‘lov bo‘lmasa — markaz to‘xtatiladi
 * (ma'lumotlar saqlanadi, to‘lovdan keyin Creator yoqadi). Birinchi to‘lov sinovni tugatadi (isTrial = false).
 */
export async function processTrials(now = new Date()) {
  const centers = await systemPrisma.center.findMany({
    where: { isTrial: true, status: "ACTIVE", paidUntil: { not: null } },
    select: { id: true, name: true, paidUntil: true },
  });
  let suspended = 0;
  for (const c of centers) {
    const owners = (await systemPrisma.user.findMany({ where: { centerId: c.id, role: "OWNER", isActive: true }, select: { id: true } })).map((u) => u.id);
    const daysLeft = Math.ceil((c.paidUntil!.getTime() - now.getTime()) / 86_400_000);
    if (daysLeft <= 0) {
      await systemPrisma.center.update({ where: { id: c.id }, data: { status: "SUSPENDED" } });
      invalidateCenterStatus(c.id);
      await logCenterEvent(c.id, "SUSPENDED", { note: "Sinov muddati tugadi" });
      const creators = (await systemPrisma.user.findMany({ where: { role: "CREATOR", isActive: true }, select: { id: true } })).map((u) => u.id);
      await notifyUsers(creators, { type: "ADMIN_MESSAGE", title: "Sinov tugadi", body: `${c.name}: sinov muddati tugadi, markaz to‘xtatildi` }).catch(() => 0);
      suspended++;
    } else if ((daysLeft === 3 || daysLeft === 1) && (await once(`trial:${c.id}:${daysLeft}`))) {
      await notifyUsers(owners, {
        type: "ADMIN_MESSAGE",
        title: "Sinov muddati tugayapti",
        body: `Bepul sinovga ${daysLeft} kun qoldi. Ishni to‘xtatmaslik uchun Sozlamalar → Tarif bo‘limidagi fakturani to‘lang.`,
      }).catch(() => 0);
    }
  }
  return suspended;
}
