import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma, systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { currentCenterId } from "@/lib/tenant";
import { isSmsConfigured } from "@/lib/sms";
import { isTelegramConfigured, sendTelegram } from "@/lib/telegram";
import { buildDailyReport, tashkentNow } from "@/lib/daily-report";
import { DEFAULT_FOLLOW_UPS, FOLLOW_UP_STATUSES, parseRules, STATUS_LABEL } from "@/lib/lead-followup";
import { birthdayStudents, DEFAULT_BIRTHDAY_TEXT } from "@/lib/birthdays";
import { DEFAULT_QA_CRITERIA, DEFAULT_SALES_SCRIPT, parseCriteria } from "@/lib/call-qa";

/**
 * Avtomatlashtirish sozlamalari: kunlik hisobot (Telegram), lidlarga avtomatik qayta murojaat,
 * tug‘ilgan kun tabriklari, sotuv skripti va qo‘ng‘iroq baholash mezonlari.
 */
export async function GET() {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const s = await getCenterSettings(centerId);
  const staff = await prisma.user.findMany({
    where: { isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } },
    select: { id: true, firstName: true, lastName: true, role: true, telegramLink: { select: { chatId: true } } },
    orderBy: [{ role: "asc" }, { firstName: "asc" }],
  });
  const [withBirthDate, today] = await Promise.all([
    prisma.student.count({ where: { birthDate: { not: null }, user: { isActive: true } } }),
    birthdayStudents(centerId, tashkentNow().ymd),
  ]);
  return NextResponse.json({
    telegramConfigured: isTelegramConfigured(),
    smsConfigured: isSmsConfigured(),
    meTelegramLinked: Boolean(staff.find((u) => u.id === session.userId)?.telegramLink?.chatId),
    dailyReport: {
      enabled: s.dailyReportEnabled,
      time: s.dailyReportTime,
      userIds: Array.isArray(s.dailyReportUserIds) ? s.dailyReportUserIds : [],
      staff: staff.map((u) => ({ id: u.id, name: `${u.firstName} ${u.lastName}`.trim(), role: u.role, telegram: Boolean(u.telegramLink?.chatId) })),
    },
    followUps: {
      rules: parseRules(s.followUpRules),
      statuses: FOLLOW_UP_STATUSES.map((v) => ({ value: v, label: STATUS_LABEL[v] })),
      defaults: DEFAULT_FOLLOW_UPS,
    },
    birthday: {
      enabled: s.birthdayGreetings,
      sms: s.birthdaySms,
      text: s.birthdayText ?? "",
      promoPercent: s.birthdayPromoPercent,
      promoDays: s.birthdayPromoDays,
      defaultText: DEFAULT_BIRTHDAY_TEXT,
      withBirthDate,
      today: today.map((t) => `${t.user.firstName} ${t.user.lastName}`.trim()),
    },
    script: {
      text: s.salesScript ?? "",
      defaultText: DEFAULT_SALES_SCRIPT,
      criteria: parseCriteria(s.callQaCriteria),
      defaultCriteria: DEFAULT_QA_CRITERIA,
    },
  });
}

/** { section: "dailyReport" | "followUps" | "birthday" | "script", ... } */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  await getCenterSettings(centerId);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
  let data: Prisma.CenterSettingsUpdateInput;

  if (b.section === "dailyReport") {
    const time = typeof b.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time) ? b.time : null;
    if (!time) return NextResponse.json({ error: "Vaqt noto‘g‘ri (masalan 21:00)" }, { status: 400 });
    const ids = Array.isArray(b.userIds) ? b.userIds.filter((x): x is string => typeof x === "string").slice(0, 30) : [];
    // Faqat shu markaz xodimlari (prisma markaz bo‘yicha cheklangan)
    const valid = ids.length ? (await prisma.user.findMany({ where: { id: { in: ids }, isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } }, select: { id: true } })).map((u) => u.id) : [];
    data = { dailyReportEnabled: b.enabled === true, dailyReportTime: time, dailyReportUserIds: valid };
  } else if (b.section === "followUps") {
    const rules = parseRules(b.rules);
    if (Array.isArray(b.rules) && rules.length !== b.rules.length) return NextResponse.json({ error: "Qoidalardan birida xato bor (holat yoki soat)" }, { status: 400 });
    if (rules.some((r) => r.enabled && r.sms && r.text.trim().length < 10)) return NextResponse.json({ error: "SMS yoqilgan qoidada matn bo‘lishi kerak" }, { status: 400 });
    const ids = new Set<string>();
    for (const r of rules) {
      if (ids.has(r.id)) r.id = `${r.id}-${ids.size}`;
      ids.add(r.id);
    }
    data = { followUpRules: rules as unknown as Prisma.InputJsonValue };
  } else if (b.section === "birthday") {
    const percent = Math.round(Number(b.promoPercent ?? 0));
    const days = Math.round(Number(b.promoDays ?? 7));
    if (!(percent >= 0 && percent <= 50)) return NextResponse.json({ error: "Chegirma 0–50%" }, { status: 400 });
    if (!(days >= 1 && days <= 60)) return NextResponse.json({ error: "Promo kod muddati 1–60 kun" }, { status: 400 });
    const text = typeof b.text === "string" ? b.text.trim().slice(0, 600) : "";
    data = { birthdayGreetings: b.enabled === true, birthdaySms: b.sms === true, birthdayText: text || null, birthdayPromoPercent: percent, birthdayPromoDays: days };
  } else if (b.section === "script") {
    const text = typeof b.text === "string" ? b.text.trim().slice(0, 6000) : "";
    const criteria = parseCriteria(b.criteria);
    data = { salesScript: text || null, callQaCriteria: criteria as unknown as Prisma.InputJsonValue };
  } else {
    return NextResponse.json({ error: "Bo‘lim noto‘g‘ri" }, { status: 400 });
  }
  await systemPrisma.centerSettings.update({ where: { centerId }, data });
  await audit(session.userId, "AUTOMATION_UPDATE", "CenterSettings", centerId, { newValue: { section: b.section } });
  return NextResponse.json({ ok: true });
}

/** { action: "test-report" } — bugungi hisobotni hozir o‘zingizga yuborish (Telegram ulangan bo‘lsa) va ko‘rsatish. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const b = (await req.json().catch(() => null)) as { action?: string } | null;
  if (b?.action !== "test-report") return NextResponse.json({ error: "Amal noto‘g‘ri" }, { status: 400 });
  const text = await buildDailyReport(centerId);
  const link = await systemPrisma.telegramLink.findUnique({ where: { userId: session.userId }, select: { chatId: true } });
  const sent = link?.chatId && isTelegramConfigured() ? await sendTelegram(link.chatId, text) : false;
  return NextResponse.json({ text, sent });
}
