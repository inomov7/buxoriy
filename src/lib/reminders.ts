import { prisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { scheduledOccurrences } from "@/lib/schedule";

/**
 * Avtomatik eslatmalar (har daqiqada ishga tushadi, har biri faqat bir marta yuboriladi):
 *  - dars boshlanishiga 15 daqiqa qolganda — guruh o'quvchilariga push
 *  - abonement tugashiga 3 kun / 1 kun qolganda va tugagan kuni — o'quvchiga push
 */

const LEAD_MINUTES = 15;

/** Kalit yangi bo'lsa true (shu jarayon va boshqa nusxalar uchun ham bir marta). */
async function once(key: string) {
  try {
    await prisma.reminderLog.create({ data: { key } });
    return true;
  } catch {
    return false;
  }
}

export async function lessonReminders(now = new Date()) {
  const groups = await prisma.group.findMany({
    where: { students: { some: { isActive: true } } },
    select: { id: true, name: true, schedules: { select: { dayOfWeek: true, startTime: true } }, course: { select: { name: true } } },
  });
  let sent = 0;
  for (const g of groups) {
    const upcoming = scheduledOccurrences(g.schedules, now, 1).filter((at) => {
      const minutes = (at.getTime() - now.getTime()) / 60000;
      return minutes > 0 && minutes <= LEAD_MINUTES;
    });
    for (const at of upcoming) {
      if (!(await once(`lesson:${g.id}:${at.toISOString()}`))) continue;
      const userIds = (
        await prisma.groupStudent.findMany({
          where: { groupId: g.id, isActive: true, student: { user: { isActive: true } } },
          select: { student: { select: { userId: true } } },
        })
      ).map((x) => x.student.userId);
      const time = at.toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" });
      sent += await notifyUsers(
        userIds,
        {
          type: "VIDEO_LESSON",
          title: `Dars ${LEAD_MINUTES} daqiqadan keyin ⏰`,
          body: `${g.course.name} · ${time}. Bosing — efir boshlanishi bilan qo'shilasiz.`,
          data: { screen: "live", room: g.name },
        },
        { persist: false }
      );
    }
  }
  return sent;
}

export async function subscriptionReminders(now = new Date()) {
  // Kuniga bir marta, ertalab 9:00 dan keyin
  if (now.getHours() < 9) return 0;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const in4 = new Date(today);
  in4.setDate(today.getDate() + 4);
  const subs = await prisma.subscription.findMany({
    where: { status: "ACTIVE", endDate: { gte: new Date(today.getTime() - 86_400_000), lt: in4 } },
    select: { id: true, endDate: true, student: { select: { userId: true } }, course: { select: { name: true } } },
  });
  let sent = 0;
  for (const s of subs) {
    const end = new Date(s.endDate);
    end.setHours(0, 0, 0, 0);
    const daysLeft = Math.round((end.getTime() - today.getTime()) / 86_400_000);
    if (![3, 1, 0, -1].includes(daysLeft)) continue;
    if (!(await once(`sub:${s.id}:${end.toISOString().slice(0, 10)}:${daysLeft}`))) continue;
    const body =
      daysLeft > 0
        ? `${s.course.name} abonementi ${daysLeft} kundan keyin tugaydi. Darslar uzilib qolmasligi uchun uzaytiring.`
        : daysLeft === 0
          ? `${s.course.name} abonementi bugun tugaydi. Ilovadan yoki markaz kassasida uzaytiring.`
          : `${s.course.name} abonementi tugadi. Darslarni davom ettirish uchun uzaytiring.`;
    sent += await notifyUsers([s.student.userId], {
      type: "SUBSCRIPTION",
      title: daysLeft >= 0 ? "Abonement tugayapti" : "Abonement tugadi",
      body,
      data: { screen: "payment" },
    });
  }
  return sent;
}

export async function runReminders() {
  const now = new Date();
  const [lessons, subs] = await Promise.all([lessonReminders(now), subscriptionReminders(now)]);
  // Eski yozuvlarni tozalash (30 kundan eski)
  await prisma.reminderLog.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } });
  return { lessons, subs };
}
