import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { logCenterEvent } from "@/lib/center-billing";
import { centerStats, normalizeCenterCode, normalizeUzPhone } from "@/lib/creator";
import { isPlanId, PLANS, type PlanId } from "@/lib/plans";

/** Barcha markazlar va ularning ko‘rsatkichlari + platforma jami. */
export async function GET() {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const centers = await systemPrisma.center.findMany({ orderBy: { createdAt: "asc" } });
  const rows = await Promise.all(
    centers.map(async (c) => ({
      ...c,
      paidUntil: c.paidUntil?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      stats: await centerStats(c.id),
    }))
  );
  const active = rows.filter((r) => r.status === "ACTIVE");
  return NextResponse.json({
    centers: rows,
    totals: {
      centers: rows.length,
      activeCenters: active.length,
      students: rows.reduce((s, r) => s + r.stats.students, 0),
      mrr: active.reduce((s, r) => s + r.monthlyPrice, 0),
      overdue: active.filter((r) => r.paidUntil && new Date(r.paidUntil) < new Date()).length,
    },
    plans: PLANS,
  });
}

/**
 * Yangi markaz: { name, code, phone?, city?, plan, maxStudents?, monthlyPrice?, paidUntil?,
 *   admin: { firstName, lastName, phone, password } } — Super admin logini ham yaratiladi.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
  const code = normalizeCenterCode(body.code);
  const plan: PlanId = isPlanId(body.plan) ? body.plan : "START";
  const admin = body.admin ?? {};
  const adminPhone = normalizeUzPhone(admin.phone);
  const adminPassword = typeof admin.password === "string" ? admin.password : "";
  const firstName = typeof admin.firstName === "string" ? admin.firstName.trim().slice(0, 60) : "";
  const lastName = typeof admin.lastName === "string" ? admin.lastName.trim().slice(0, 60) : "";

  if (name.length < 2) return NextResponse.json({ error: "Markaz nomini kiriting" }, { status: 400 });
  if (!code) return NextResponse.json({ error: "Kod 3–12 belgi: lotin harf, raqam yoki -" }, { status: 400 });
  if (!firstName || !adminPhone) {
    return NextResponse.json({ error: "Super admin ismi va telefon raqamini kiriting" }, { status: 400 });
  }
  if (adminPassword.length < 6) {
    return NextResponse.json({ error: "Parol kamida 6 belgidan iborat bo‘lsin" }, { status: 400 });
  }
  if (await systemPrisma.center.findUnique({ where: { code } })) {
    return NextResponse.json({ error: "Bu kod band — boshqasini tanlang" }, { status: 409 });
  }

  const preset = PLANS[plan];
  const int = (v: unknown, fallback: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const paidUntil = typeof body.paidUntil === "string" && body.paidUntil ? new Date(body.paidUntil) : null;
  const phone = normalizeUzPhone(body.phone) ?? "";

  const center = await systemPrisma.$transaction(async (tx) => {
    const c = await tx.center.create({
      data: {
        name,
        code,
        phone,
        city: typeof body.city === "string" ? body.city.trim().slice(0, 60) : "",
        plan,
        maxStudents: int(body.maxStudents, preset.maxStudents),
        monthlyPrice: int(body.monthlyPrice, preset.monthlyPrice),
        paidUntil: paidUntil && !Number.isNaN(paidUntil.getTime()) ? paidUntil : null,
      },
    });
    await tx.centerSettings.create({ data: { centerId: c.id, centerName: name, phone } });
    await tx.user.create({
      data: {
        centerId: c.id,
        phone: adminPhone,
        password: await hashPassword(adminPassword),
        firstName,
        lastName,
        role: "OWNER",
      },
    });
    return c;
  });
  await logCenterEvent(center.id, "CREATED", { toPlan: center.plan, toPrice: center.monthlyPrice });
  await audit(session.userId, "CENTER_CREATE", "Center", center.id, { newValue: { name, code, plan } });
  return NextResponse.json(center, { status: 201 });
}
