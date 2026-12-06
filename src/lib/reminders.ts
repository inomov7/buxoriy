import { prisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { scheduledOccurrences } from "@/lib/schedule";
import { dailyBackup } from "@/lib/backup";
import { ensureMonthlyInvoices } from "@/lib/center-billing";
import { getCenterSettings } from "@/lib/center";
import { sendSms } from "@/lib/sms";
import { sendTelegramDocument, telegramChats, telegramToUsers } from "@/lib/telegram";
import { parentUsersOf } from "@/lib/parents";
import { monthKey, monthlyReport, reportSummaryText } from "@/lib/growth";
import { monthlyReportPdf } from "@/lib/pdf";
import { syncAllTelephony } from "@/lib/telephony";
import { autoUnfreeze, expireSubscriptions } from "@/lib/subscriptions";
import { applyOverrides, loadOverrides } from "@/lib/overrides";
import { processTrials } from "@/lib/trials";
import { syncAllMeta } from "@/lib/meta-leads";
import { processDueConversions } from "@/lib/meta-conversions";
import { syncAllAdSpend } from "@/lib/meta-spend";
import { checkLeadSla } from "@/lib/lead-routing";
import { installmentReminders } from "@/lib/installments";
import { dailyReports } from "@/lib/daily-report";
import { processFollowUps } from "@/lib/lead-followup";
import { syncAllAudiences } from "@/lib/meta-audiences";
import { birthdayGreetings } from "@/lib/birthdays";
import { autoBackupToTelegram } from "@/lib/center-backup";
import { CRON_TICK_KEY } from "@/lib/cron-state";

/**
 * Avtomatik eslatmalar (har daqiqada ishga tushadi, har biri faqat bir marta yuboriladi).
 * Kanallar har bir markaz sozlamalariga ko‘ra: push (doim), Telegram (ulanganlarga), SMS (yoqilgan bo‘lsa).
 *  - dars boshlanishiga 15 daqiqa qolganda — o‘quvchilarga push + Telegram
 *  - abonement tugashiga 3 / 1 kun qolganda, tugagan kuni va ertasi — o‘quvchi va ota-onaga
 *  - har oyning 1-sanasida — ota-onaga o‘tgan oy hisoboti (Telegram'ga PDF, SMS'da qisqacha)
 * Cron so‘rovi markaz tokenisiz ishlaydi: barcha markazlar bo‘ylab, har biri o‘z sozlamasi bilan.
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

/** Markaz sozlamalari (bir ishga tushirish davomida keshlanadi). */
function settingsCache() {
  const cache = new Map<string, Awaited<ReturnType<typeof getCenterSettings>>>();
  return async (centerId: string | null | undefined) => {
    const key = centerId ?? "default";
    if (!cache.has(key)) cache.set(key, await getCenterSettings(key));
    return cache.get(key)!;
  };
}

export async function lessonReminders(now = new Date()) {
  const settings = settingsCache();
  const groups = await prisma.group.findMany({
    where: { students: { some: { isActive: true } } },
    select: {
      id: true,
      name: true,
      schedules: { select: { dayOfWeek: true, startTime: true } },
      course: { select: { name: true, centerId: true } },
    },
  });
  let sent = 0;
  const overrides = await loadOverrides(groups.map((g) => g.id), new Date(now.getTime() - 86_400_000), new Date(now.getTime() + 2 * 86_400_000));
  for (const g of groups) {
    // Bekor qilingan dars eslatilmaydi, ko‘chirilgani — yangi vaqtida
    const upcoming = applyOverrides(g.id, scheduledOccurrences(g.schedules, new Date(now.getTime() - 86_400_000), 3), overrides).map((l) => l.at).filter((at) => {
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
      if ((await settings(g.course.centerId)).telegramReminders) {
        sent += await telegramToUsers(userIds, `⏰ ${g.course.name} darsi ${LEAD_MINUTES} daqiqadan keyin (${time}).`);
      }
    }
  }
  return sent;
}

export async function subscriptionReminders(now = new Date()) {
  // Kuniga bir marta, ertalab 9:00 dan keyin
  if (now.getHours() < 9) return 0;
  const settings = settingsCache();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const in4 = new Date(today);
  in4.setDate(today.getDate() + 4);
  const subs = await prisma.subscription.findMany({
    where: { status: "ACTIVE", endDate: { gte: new Date(today.getTime() - 86_400_000), lt: in4 } },
    select: {
      id: true,
      endDate: true,
      studentId: true,
      student: { select: { userId: true, parentPhone: true, user: { select: { firstName: true, phone: true, centerId: true } } } },
      course: { select: { name: true } },
    },
  });
  const parents = await parentUsersOf(subs.map((s) => s.studentId));
  let sent = 0;
  for (const s of subs) {
    const end = new Date(s.endDate);
    end.setHours(0, 0, 0, 0);
    const daysLeft = Math.round((end.getTime() - today.getTime()) / 86_400_000);
    if (![3, 1, 0, -1].includes(daysLeft)) continue;
    const cfg = await settings(s.student.user.centerId);
    if (!cfg.debtReminders) continue;
    if (!(await once(`sub:${s.id}:${end.toISOString().slice(0, 10)}:${daysLeft}`))) continue;
    const body =
      daysLeft > 0
        ? `${s.course.name} abonementi ${daysLeft} kundan keyin tugaydi. Darslar uzilib qolmasligi uchun uzaytiring.`
        : daysLeft === 0
          ? `${s.course.name} abonementi bugun tugaydi. Markaz kassasida uzaytiring.`
          : `${s.course.name} abonementi tugadi. Darslarni davom ettirish uchun uzaytiring.`;
    const parentIds = parents.get(s.studentId) ?? [];
    sent += await notifyUsers([s.student.userId, ...parentIds], {
      type: "SUBSCRIPTION",
      title: daysLeft >= 0 ? "Abonement tugayapti" : "Abonement tugadi",
      body,
      data: { screen: "payment" },
    });
    if (cfg.telegramReminders) {
      await telegramToUsers([s.student.userId, ...parentIds], `💳 ${cfg.centerName}: ${s.student.user.firstName} — ${body}`);
    }
    // SMS pullik — faqat 1 kun qolganda va tugagan kuni ertasiga
    if (cfg.smsReminders && (daysLeft === 1 || daysLeft === -1)) {
      const text = `${cfg.centerName}: ${s.student.user.firstName}ning ${body}`;
      await sendSms(s.student.user.phone, text, { purpose: "debt_reminder", centerId: s.student.user.centerId });
      if (s.student.parentPhone) await sendSms(s.student.parentPhone, text, { purpose: "debt_reminder", centerId: s.student.user.centerId });
    }
  }
  return sent;
}

/** Har oyning 1-sanasida (10:00 dan keyin) ota-onaga o‘tgan oy hisoboti. */
export async function parentMonthlyReports(now = new Date()) {
  if (now.getDate() !== 1 || now.getHours() < 10) return 0;
  const settings = settingsCache();
  const prev = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 15));
  const students = await prisma.student.findMany({
    where: {
      user: { isActive: true },
      groupStudents: { some: { isActive: true } },
      OR: [{ parentPhone: { not: null } }, { parentLinks: { some: {} } }],
    },
    select: { id: true, parentPhone: true, user: { select: { centerId: true } } },
  });
  const parents = await parentUsersOf(students.map((s) => s.id));
  let sent = 0;
  for (const s of students) {
    const cfg = await settings(s.user.centerId);
    if (!cfg.parentMonthlyReport) continue;
    if (!(await once(`parent-report:${s.id}:${prev}`))) continue;
    const report = await monthlyReport(s.id, prev);
    if (!report || report.attendance.total === 0) continue;
    const summary = reportSummaryText(report, cfg.centerName);
    const parentIds = parents.get(s.id) ?? [];
    sent += await notifyUsers(parentIds, {
      type: "ATTENDANCE",
      title: `${report.student.name}: ${prev} oy hisoboti`,
      body: summary,
      data: { screen: "parent-report", studentId: s.id, month: prev },
    });
    if (cfg.telegramReminders && parentIds.length) {
      const chats = await telegramChats(parentIds);
      if (chats.size) {
        const pdf = await monthlyReportPdf(report, cfg.centerName);
        for (const chatId of chats.values()) await sendTelegramDocument(chatId, `hisobot-${prev}.pdf`, pdf, summary.slice(0, 1000));
      }
    }
    if (cfg.smsReminders && s.parentPhone) {
      await sendSms(s.parentPhone, summary, { purpose: "parent_report", centerId: s.user.centerId });
    }
  }
  return sent;
}

export async function runReminders() {
  const now = new Date();
  // Monitoring uchun: rejalashtiruvchi oxirgi marta qachon ishladi (/api/v1/health)
  (globalThis as unknown as { __cronTick?: number }).__cronTick = now.getTime();
  // Serverless (Vercel) da har chaqiruv alohida jarayon — oxirgi ishga tushish bazada ham saqlanadi
  await prisma.reminderLog.upsert({ where: { key: CRON_TICK_KEY }, create: { key: CRON_TICK_KEY, createdAt: now }, update: { createdAt: now } }).catch(() => null);
  const [lessons, subs, reports] = await Promise.all([lessonReminders(now), subscriptionReminders(now), parentMonthlyReports(now)]);
  // Har kuni tunda — bazaning zaxira nusxasi; oy boshida — markazlarga ijara fakturalari
  await dailyBackup(now);
  if (await once(`invoices:${now.toISOString().slice(0, 10)}`)) await ensureMonthlyInvoices(now);
  // O‘zi ro‘yxatdan o‘tgan markazlarning sinov muddati
  await processTrials(now);
  // Muzlatish muddati tugagan abonementlar avtomatik ochiladi
  await autoUnfreeze(now);
  // Tugagan abonementlar holati (ro‘yxatlarda "Faol" bo‘lib qolmasin)
  await expireSubscriptions(now).catch((e) => console.error("Abonement holati xatosi:", e));
  // IP-telefoniya: ATS tarixidan qo‘ng‘iroqlarni sinxronlash (10 daqiqada bir)
  await syncAllTelephony(now);
  // Instagram/Facebook lidlari: navbatdagi hodisalar har daqiqada, sahifalar sinxroni har 5 daqiqada
  await syncAllMeta(now).catch((e) => console.error("Meta sinxron xatosi:", e));
  // Lid bosqichlarini Meta Conversions API'ga yuborish (navbat)
  await processDueConversions(now).catch((e) => console.error("Meta CAPI xatosi:", e));
  // Bo‘lib to‘lash: muddati yaqin / o‘tgan qismlar
  await installmentReminders(now).catch((e) => console.error("Bo‘lib to‘lash eslatmasi xatosi:", e));
  // Javob berilmagan lidlar: ogohlantirish va boshqa operatorga o‘tkazish
  await checkLeadSla(now).catch((e) => console.error("Lid SLA xatosi:", e));
  // Meta reklama xarajati (har 3 soatda)
  await syncAllAdSpend(now).catch((e) => console.error("Meta xarajat xatosi:", e));
  // Lidlarga avtomatik qayta murojaat (har 5 daqiqada)
  await processFollowUps(now, once).catch((e) => console.error("Qayta murojaat xatosi:", e));
  // Egasiga kunlik hisobot (sozlangan vaqtda, kuniga bir marta)
  await dailyReports(now, once).catch((e) => console.error("Kunlik hisobot xatosi:", e));
  // Tug‘ilgan kun tabriklari (09:00 dan keyin)
  await birthdayGreetings(now, once).catch((e) => console.error("Tug‘ilgan kun xatosi:", e));
  // Markaz ma'lumotlari zaxirasi super admin Telegram'iga (yoqilgan bo‘lsa, kuniga bir marta)
  await autoBackupToTelegram(now, once).catch((e) => console.error("Markaz zaxirasi xatosi:", e));
  // Meta reklama auditoriyalari (kuniga bir marta yangilanadi)
  await syncAllAudiences(now).catch((e) => console.error("Meta auditoriya xatosi:", e));
  // Eski yozuvlarni tozalash (30 kundan eski)
  await prisma.reminderLog.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } });
  // Qayta ishlangan Meta hodisalari 90 kundan keyin o‘chiriladi (lidlarning o‘zi qoladi)
  await prisma.metaLeadEvent.deleteMany({ where: { status: { in: ["DONE", "IGNORED"] }, receivedAt: { lt: new Date(now.getTime() - 90 * 86_400_000) } } });
  await prisma.metaConversionEvent.deleteMany({ where: { status: { in: ["SENT", "SKIPPED"] }, createdAt: { lt: new Date(now.getTime() - 90 * 86_400_000) } } });
  return { lessons, subs, reports };
}
