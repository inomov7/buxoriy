import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { normalizeCenterCode, normalizeUzPhone } from "@/lib/creator";
import { logCenterEvent } from "@/lib/center-billing";
import { notifyUsers } from "@/lib/notify";
import { passwordProblem } from "@/lib/passwords";
import { PLANS } from "@/lib/plans";
import { checkLimit, clientIp, hit } from "@/lib/rate-limit";

import { TRIAL_DAYS } from "@/lib/trials";

/**
 * O‘quv markazining o‘zi ro‘yxatdan o‘tishi: 14 kunlik bepul sinov ("Start" tarifi).
 * { centerName, code, city?, centerPhone?, firstName, lastName?, phone, password }
 * Bir IP'dan soatiga 3 ta urinish. Sinov tugaguncha to‘lov qilinmasa — markaz to‘xtatiladi.
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  const key = `signup:${ip}`;
  const limit = checkLimit(key, 3);
  if (limit.blocked) return NextResponse.json({ error: "Juda ko‘p urinish — bir soatdan keyin qayta urining" }, { status: 429 });

  const body = await req.json().catch(() => ({}));
  const name = typeof body.centerName === "string" ? body.centerName.trim().slice(0, 120) : "";
  const code = normalizeCenterCode(body.code);
  const phone = normalizeUzPhone(body.phone);
  const centerPhone = normalizeUzPhone(body.centerPhone) ?? phone ?? "";
  const firstName = typeof body.firstName === "string" ? body.firstName.trim().slice(0, 60) : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 60) : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (name.length < 2) return NextResponse.json({ error: "Markaz nomini kiriting" }, { status: 400 });
  if (!code) return NextResponse.json({ error: "Kod 3–12 belgi: lotin harf, raqam yoki -" }, { status: 400 });
  if (!firstName || !phone) return NextResponse.json({ error: "Ismingiz va telefon raqamingizni kiriting" }, { status: 400 });
  const weak = passwordProblem(password);
  if (weak) return NextResponse.json({ error: weak }, { status: 400 });

  hit(key, 60 * 60_000);
  if (await systemPrisma.center.findUnique({ where: { code } })) {
    return NextResponse.json({ error: "Bu kod band — boshqasini tanlang" }, { status: 409 });
  }

  const plan = PLANS.START;
  const paidUntil = new Date(Date.now() + TRIAL_DAYS * 86_400_000);
  const center = await systemPrisma.$transaction(async (tx) => {
    const c = await tx.center.create({
      data: {
        name,
        code,
        phone: centerPhone,
        city: typeof body.city === "string" ? body.city.trim().slice(0, 60) : "",
        plan: "START",
        maxStudents: plan.maxStudents,
        monthlyPrice: plan.monthlyPrice,
        paidUntil,
        isTrial: true,
        note: "O‘zi ro‘yxatdan o‘tgan (sinov)",
      },
    });
    await tx.centerSettings.create({ data: { centerId: c.id, centerName: name, phone: centerPhone } });
    await tx.user.create({
      data: { centerId: c.id, phone, password: await hashPassword(password), firstName, lastName, role: "OWNER" },
    });
    return c;
  });
  await logCenterEvent(center.id, "CREATED", { toPlan: "START", toPrice: plan.monthlyPrice, note: "Sinov" });

  const creators = await systemPrisma.user.findMany({ where: { role: "CREATOR", isActive: true }, select: { id: true } });
  void notifyUsers(creators.map((c) => c.id), {
    type: "ADMIN_MESSAGE",
    title: "Yangi markaz ro‘yxatdan o‘tdi",
    body: `${name} (${code}) — ${TRIAL_DAYS} kunlik sinov, ${phone}`,
    data: { centerId: center.id },
  }).catch(() => 0);

  return NextResponse.json({ ok: true, centerId: center.id, code, trialUntil: paidUntil.toISOString() }, { status: 201 });
}
