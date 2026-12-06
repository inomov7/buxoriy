import { randomBytes } from "crypto";
import { systemPrisma } from "@/lib/db";
import { tashkentNow } from "@/lib/daily-report";
import { notifyUsers } from "@/lib/notify";
import { parentUsersOf } from "@/lib/parents";
import { isSmsConfigured, sendSms } from "@/lib/sms";
import { telegramToUsers } from "@/lib/telegram";

/**
 * Tug‘ilgan kun tabrigi (har kuni 09:00 dan keyin, har o‘quvchiga yiliga bir marta):
 * o‘quvchi va ota-onasiga Telegram (ulangan bo‘lsa), ixtiyoriy SMS va bir martalik chegirma promo kodi.
 * Xodimlarga "bugun tug‘ilgan kunlar" ro‘yxati — qo‘ng‘iroq qilib tabriklash uchun.
 */

export const DEFAULT_BIRTHDAY_TEXT = "🎉 {ism}, tug‘ilgan kuningiz bilan! {markaz} jamoasi sizga sog‘lik, omad va yangi yutuqlar tilaydi.{promo}";

export function birthdayMessage(tpl: string | null | undefined, v: { name: string; center: string; code?: string | null; percent: number; days: number }) {
  const promo = v.code ? ` Sovg‘a: ${v.code} promokodi bilan keyingi to‘lovga ${v.percent}% chegirma (${v.days} kun amal qiladi).` : "";
  return (tpl?.trim() || DEFAULT_BIRTHDAY_TEXT)
    .replaceAll("{ism}", v.name)
    .replaceAll("{markaz}", v.center)
    .replaceAll("{promo}", promo)
    .replaceAll("{kod}", v.code ?? "")
    .slice(0, 600);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Bugun tug‘ilgan kuni bo‘lgan faol o‘quvchilar (29-fevral — kabisa bo‘lmagan yilda 28-fevralda). */
export async function birthdayStudents(centerId: string, ymd: string) {
  const mmdd = ymd.slice(5);
  const days = mmdd === "02-28" && !isLeap(Number(ymd.slice(0, 4))) ? ["02-28", "02-29"] : [mmdd];
  const rows = await systemPrisma.$queryRaw<{ id: string }[]>`
    SELECT s.id FROM "Student" s JOIN "User" u ON u.id = s."userId"
    WHERE u."centerId" = ${centerId} AND u."isActive" = true AND s."birthDate" IS NOT NULL
      AND to_char(s."birthDate", 'MM-DD') = ANY(${days})`;
  if (!rows.length) return [];
  return systemPrisma.student.findMany({
    where: { id: { in: rows.map((r) => r.id) } },
    select: { id: true, userId: true, user: { select: { firstName: true, lastName: true, phone: true } } },
  });
}

async function promoFor(centerId: string, name: string, percent: number, days: number, createdById: string) {
  for (let i = 0; i < 3; i++) {
    const code = `TUGILGAN-${randomBytes(3).toString("hex").toUpperCase()}`;
    try {
      await systemPrisma.promoCode.create({
        data: { centerId, code, description: `Tug‘ilgan kun sovg‘asi: ${name}`.slice(0, 200), discountPercent: percent, maxUses: 1, validUntil: new Date(Date.now() + days * 86_400_000), createdById },
      });
      return code;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e;
    }
  }
  return null;
}

export async function birthdayGreetings(now = new Date(), once: (key: string) => Promise<boolean>) {
  const { ymd, hm } = tashkentNow(now);
  if (hm < "09:00") return 0;
  const centers = await systemPrisma.centerSettings.findMany({
    where: { birthdayGreetings: true, centerId: { not: null } },
    select: { centerId: true, centerName: true, birthdaySms: true, birthdayText: true, birthdayPromoPercent: true, birthdayPromoDays: true },
  });
  let sent = 0;
  for (const c of centers) {
    const centerId = c.centerId!;
    const students = await birthdayStudents(centerId, ymd);
    if (!students.length) continue;
    const owner = await systemPrisma.user.findFirst({ where: { centerId, role: "OWNER", isActive: true }, select: { id: true }, orderBy: { createdAt: "asc" } });
    const parents = await parentUsersOf(students.map((s) => s.id));
    const percent = Math.min(50, Math.max(0, c.birthdayPromoPercent));
    const days = Math.min(60, Math.max(1, c.birthdayPromoDays));
    for (const s of students) {
      if (!(await once(`bday:${s.id}:${ymd.slice(0, 4)}`))) continue;
      const code = percent > 0 && owner ? await promoFor(centerId, `${s.user.firstName} ${s.user.lastName}`.trim(), percent, days, owner.id).catch(() => null) : null;
      const text = birthdayMessage(c.birthdayText, { name: s.user.firstName, center: c.centerName, code, percent, days });
      sent += await telegramToUsers([s.userId, ...(parents.get(s.id) ?? [])], text).catch(() => 0);
      if (c.birthdaySms && isSmsConfigured()) await sendSms(s.user.phone, text.replace(/^🎉\s*/, ""), { purpose: "birthday", centerId }).catch(() => null);
    }
    // Xodimlarga ro‘yxat — kuniga bir marta
    if (!(await once(`bday-staff:${centerId}:${ymd}`))) continue;
    const staff = await systemPrisma.user.findMany({ where: { centerId, isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } }, select: { id: true } });
    const names = students.map((s) => `${s.user.firstName} ${s.user.lastName}`.trim());
    await notifyUsers(staff.map((u) => u.id), {
      type: "ADMIN_MESSAGE",
      title: `🎂 Bugun ${students.length} o‘quvchining tug‘ilgan kuni`,
      body: names.join(", ").slice(0, 240),
      data: { screen: "birthdays" },
    }).catch(() => 0);
  }
  return sent;
}
