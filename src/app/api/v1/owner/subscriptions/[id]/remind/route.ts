import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { notifyUsers } from "@/lib/notify";
import { parentUsersOf } from "@/lib/parents";
import { sendSms } from "@/lib/sms";
import { telegramToUsers } from "@/lib/telegram";

type Params = { params: Promise<{ id: string }> };

/** Abonement eslatmasi bitta o‘quvchiga: ilova + Telegram (o‘quvchi va ota-ona), { sms: true } bo‘lsa SMS ham. */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const sub = await prisma.subscription.findUnique({
    where: { id },
    include: { course: { select: { name: true, price: true } }, student: { select: { id: true, userId: true, parentPhone: true, user: { select: { firstName: true, phone: true } } } } },
  });
  if (!sub) return NextResponse.json({ error: "Abonement topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const { centerName } = await getCenterSettings();
  const now = new Date();
  const text =
    sub.endDate < now
      ? `${sub.course.name} abonementi ${sub.endDate.toLocaleDateString("ru-RU")} da tugagan. To‘lov: ${sub.course.price.toLocaleString("ru-RU")} so‘m.`
      : `${sub.course.name} abonementi ${sub.endDate.toLocaleDateString("ru-RU")} da tugaydi. To‘lov: ${sub.course.price.toLocaleString("ru-RU")} so‘m.`;
  const parents = (await parentUsersOf([sub.student.id])).get(sub.student.id) ?? [];
  const users = [sub.student.userId, ...parents];
  await notifyUsers(users, { type: "SUBSCRIPTION", title: "To‘lov eslatmasi", body: text, data: { screen: "payment" } }).catch(() => 0);
  const telegram = await telegramToUsers(users, `💳 ${centerName}: ${sub.student.user.firstName} — ${text}`).catch(() => 0);
  let sms: string | null = null;
  if (body.sms === true) {
    const r = await sendSms(sub.student.parentPhone ?? sub.student.user.phone, `${centerName}: ${sub.student.user.firstName} — ${text}`, {
      purpose: "debt_reminder",
      sentById: session.userId,
    });
    sms = r.status;
  }
  await audit(session.userId, "SUBSCRIPTION_REMIND", "Subscription", id, { newValue: { telegram, sms } });
  return NextResponse.json({ ok: true, telegram, sms });
}
