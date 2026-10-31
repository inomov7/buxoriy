import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { listDebtors } from "@/lib/debts";
import { notifyUsers } from "@/lib/notify";
import { parentUsersOf } from "@/lib/parents";
import { sendSms } from "@/lib/sms";
import { telegramToUsers } from "@/lib/telegram";

/** Qarzdorlar ro‘yxati va jami summa. */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const debtors = await listDebtors();
  return NextResponse.json({
    total: debtors.reduce((s, d) => s + d.amount, 0),
    debtors: debtors.map((d) => ({ ...d, endDate: d.endDate?.toISOString() ?? null })),
  });
}

/**
 * Eslatma yuborish: { studentIds?: string[] (bo‘sh — hammasiga), sms?: boolean }.
 * Ilova (push) + Telegram o‘quvchi va ota-onaga; SMS — so‘ralsa. Bir o‘quvchiga kuniga bir marta.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const only = Array.isArray(body.studentIds) ? new Set(body.studentIds.map(String)) : null;
  const debtors = (await listDebtors()).filter((d) => !only || only.has(d.studentId));
  if (!debtors.length) return NextResponse.json({ error: "Qarzdor tanlanmagan" }, { status: 400 });

  const { centerName } = await getCenterSettings();
  const parents = await parentUsersOf(debtors.map((d) => d.studentId));
  const day = new Date().toISOString().slice(0, 10);
  let sent = 0;
  let skipped = 0;
  let sms = 0;
  for (const d of debtors) {
    // Kuniga bir marta (qayta bosilsa ham o‘quvchini bezovta qilmaymiz)
    try {
      await prisma.reminderLog.create({ data: { key: `debt-manual:${d.studentId}:${d.courseId}:${day}` } });
    } catch {
      skipped++;
      continue;
    }
    const text = d.endDate
      ? `${d.course} abonementi ${d.endDate.toLocaleDateString("ru-RU")} da tugagan. To‘lov: ${d.amount.toLocaleString("ru-RU")} so‘m.`
      : `${d.course} kursi uchun to‘lov qilinmagan: ${d.amount.toLocaleString("ru-RU")} so‘m.`;
    const users = [d.userId, ...(parents.get(d.studentId) ?? [])];
    await notifyUsers(users, { type: "SUBSCRIPTION", title: "To‘lov eslatmasi", body: text, data: { screen: "payment" } }).catch(() => 0);
    await telegramToUsers(users, `💳 ${centerName}: ${d.name} — ${text}`).catch(() => 0);
    if (body.sms === true) {
      const r = await sendSms(d.parentPhone ?? d.phone, `${centerName}: ${d.name} — ${text}`, { purpose: "debt_reminder", sentById: session.userId });
      if (r.status === "SENT") sms++;
    }
    sent++;
  }
  await audit(session.userId, "DEBT_REMIND", "Student", "bulk", { newValue: { sent, skipped, sms } });
  return NextResponse.json({ sent, skipped, sms });
}
