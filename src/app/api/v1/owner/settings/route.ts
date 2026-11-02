import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";

export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  return NextResponse.json(await getCenterSettings());
}

const TEXT_FIELDS = ["centerName", "phone", "email", "address", "telegram", "workingHours"] as const;

export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const data: Record<string, string | number | boolean> = {};
  for (const f of TEXT_FIELDS) {
    if (typeof body[f] === "string") data[f] = body[f].trim().slice(0, 200);
  }
  // Avtomatik eslatmalar kanallari
  for (const f of ["smsReminders", "telegramReminders", "debtReminders", "parentMonthlyReport"] as const) {
    if (typeof body[f] === "boolean") data[f] = body[f];
  }
  if (data.centerName === "") {
    return NextResponse.json({ error: "Markaz nomi bo'sh bo'lishi mumkin emas" }, { status: 400 });
  }
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email))) {
    return NextResponse.json({ error: "Email noto'g'ri" }, { status: 400 });
  }
  if (typeof body.contractTerms === "string") data.contractTerms = body.contractTerms.trim().slice(0, 5000);
  if (body.siblingDiscountPercent !== undefined) {
    const pct = Number(body.siblingDiscountPercent);
    if (!Number.isInteger(pct) || pct < 0 || pct > 50) {
      return NextResponse.json({ error: "Oilaviy chegirma 0–50% oralig‘ida" }, { status: 400 });
    }
    data.siblingDiscountPercent = pct;
  }
  if (body.defaultSubscriptionDays !== undefined) {
    const days = Number(body.defaultSubscriptionDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return NextResponse.json({ error: "Abonement kunlari 1–365 oralig'ida bo'lishi kerak" }, { status: 400 });
    }
    data.defaultSubscriptionDays = days;
  }

  const before = await getCenterSettings();
  const updated = await prisma.centerSettings.update({ where: { id: before.id }, data });
  await audit(session.userId, "SETTINGS_UPDATE", "CenterSettings", "default", {
    oldValue: before,
    newValue: data,
  });
  return NextResponse.json(updated);
}
