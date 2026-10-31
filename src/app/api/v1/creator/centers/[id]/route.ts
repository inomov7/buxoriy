import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize, invalidateCenterStatus } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { centerStats, normalizeUzPhone } from "@/lib/creator";
import { isPlanId } from "@/lib/plans";
import { DEFAULT_CENTER_ID } from "@/lib/tenant";
import { logCenterEvent } from "@/lib/center-billing";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const center = await systemPrisma.center.findUnique({ where: { id: (await params).id } });
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const admins = await systemPrisma.user.findMany({
    where: { centerId: center.id, role: "OWNER" },
    orderBy: { createdAt: "asc" },
    select: { id: true, firstName: true, lastName: true, phone: true, isActive: true, lastLoginAt: true, createdAt: true },
  });
  const invoices = await systemPrisma.centerInvoice.findMany({ where: { centerId: center.id }, orderBy: { period: "desc" }, take: 24 });
  return NextResponse.json({ center, admins, invoices, stats: await centerStats(center.id) });
}

/** { name?, phone?, city?, plan?, maxStudents?, monthlyPrice?, paidUntil?, status?, note? } */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const before = await systemPrisma.center.findUnique({ where: { id: (await params).id } });
  if (!before) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim().length >= 2) data.name = body.name.trim().slice(0, 120);
  if (body.phone !== undefined) data.phone = normalizeUzPhone(body.phone) ?? "";
  if (typeof body.city === "string") data.city = body.city.trim().slice(0, 60);
  if (isPlanId(body.plan)) data.plan = body.plan;
  for (const key of ["maxStudents", "monthlyPrice"] as const) {
    if (body[key] !== undefined) {
      const n = Math.round(Number(body[key]));
      if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: "Qiymat noto‘g‘ri" }, { status: 400 });
      data[key] = n;
    }
  }
  if (body.paidUntil !== undefined) {
    const d = body.paidUntil ? new Date(body.paidUntil) : null;
    if (d && Number.isNaN(d.getTime())) return NextResponse.json({ error: "Sana noto‘g‘ri" }, { status: 400 });
    data.paidUntil = d;
  }
  if (body.status === "ACTIVE" || body.status === "SUSPENDED") {
    if (body.status === "SUSPENDED" && before.id === DEFAULT_CENTER_ID) {
      return NextResponse.json({ error: "Asosiy markazni to‘xtatib bo‘lmaydi" }, { status: 400 });
    }
    data.status = body.status;
    // Creator qo‘lda yoqsa — sinov rejimi tugaydi (avtomatik qayta to‘xtatilmasin)
    if (body.status === "ACTIVE") data.isTrial = false;
  }
  if (typeof body.note === "string") data.note = body.note.trim().slice(0, 500) || null;

  const center = await systemPrisma.center.update({ where: { id: before.id }, data });
  if (typeof data.name === "string") {
    await systemPrisma.centerSettings.updateMany({ where: { centerId: center.id }, data: { centerName: data.name } });
  }
  invalidateCenterStatus(center.id);
  // Platforma tarixi: tarif o‘zgarishi va markaz ketishi/qaytishi (MRR grafigi uchun)
  if (center.plan !== before.plan || center.monthlyPrice !== before.monthlyPrice) {
    await logCenterEvent(center.id, "PLAN_CHANGED", {
      fromPlan: before.plan,
      toPlan: center.plan,
      fromPrice: before.monthlyPrice,
      toPrice: center.monthlyPrice,
    });
  }
  if (center.status !== before.status) await logCenterEvent(center.id, center.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVATED");
  await audit(session.userId, "CENTER_UPDATE", "Center", center.id, {
    oldValue: { status: before.status, plan: before.plan, monthlyPrice: before.monthlyPrice },
    newValue: data,
  });
  return NextResponse.json(center);
}
