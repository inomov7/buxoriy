import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { currentCenterId } from "@/lib/tenant";
import { isPlanId, PLANS, type PlanId } from "@/lib/plans";

async function centerOf() {
  const centerId = await currentCenterId();
  return centerId ? systemPrisma.center.findUnique({ where: { id: centerId }, select: { id: true, name: true, plan: true, maxStudents: true, monthlyPrice: true } }) : null;
}

/** Tariflar ro‘yxati, joriy foydalanish va tarif o‘zgartirish so‘rovlari tarixi. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const center = await centerOf();
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const [students, requests] = await Promise.all([
    systemPrisma.user.count({ where: { centerId: center.id, role: "STUDENT", isActive: true } }),
    systemPrisma.planChangeRequest.findMany({ where: { centerId: center.id }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  return NextResponse.json({
    current: center.plan,
    students,
    plans: Object.entries(PLANS).map(([id, p]) => ({ id, ...p })),
    requests: requests.map((r) => ({
      id: r.id,
      fromPlan: r.fromPlan,
      toPlan: r.toPlan,
      status: r.status,
      note: r.note,
      answer: r.answer,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
    })),
  });
}

/** So‘rov: { toPlan, note? } — Creator tasdiqlagach yangi tarif va narx kuchga kiradi. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const center = await centerOf();
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (!isPlanId(body.toPlan)) return NextResponse.json({ error: "Tarifni tanlang" }, { status: 400 });
  const toPlan: PlanId = body.toPlan;
  if (toPlan === center.plan) return NextResponse.json({ error: "Bu sizning joriy tarifingiz" }, { status: 400 });

  const pending = await systemPrisma.planChangeRequest.findFirst({ where: { centerId: center.id, status: "PENDING" }, select: { id: true } });
  if (pending) return NextResponse.json({ error: "Oldingi so‘rov hali ko‘rib chiqilmoqda — avval uni bekor qiling" }, { status: 409 });

  const students = await systemPrisma.user.count({ where: { centerId: center.id, role: "STUDENT", isActive: true } });
  if (students > PLANS[toPlan].maxStudents) {
    return NextResponse.json(
      { error: `${PLANS[toPlan].label} tarifi ${PLANS[toPlan].maxStudents} o‘quvchigacha — sizda ${students} ta faol o‘quvchi bor` },
      { status: 400 }
    );
  }

  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;
  const request = await systemPrisma.planChangeRequest.create({
    data: { centerId: center.id, fromPlan: center.plan, toPlan, note, requestedBy: session.userId },
  });
  await audit(session.userId, "PLAN_REQUEST", "Center", center.id, { newValue: { fromPlan: center.plan, toPlan } });

  const creators = await systemPrisma.user.findMany({ where: { role: "CREATOR", isActive: true }, select: { id: true } });
  void notifyUsers(creators.map((c) => c.id), {
    type: "ADMIN_MESSAGE",
    title: "Tarif o‘zgartirish so‘rovi",
    body: `${center.name}: ${PLANS[center.plan as PlanId]?.label ?? center.plan} → ${PLANS[toPlan].label}`,
    data: { centerId: center.id },
  }).catch(() => 0);
  return NextResponse.json({ id: request.id }, { status: 201 });
}

/** Kutilayotgan so‘rovni bekor qilish. */
export async function DELETE() {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const center = await centerOf();
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const res = await systemPrisma.planChangeRequest.updateMany({
    where: { centerId: center.id, status: "PENDING" },
    data: { status: "CANCELLED", decidedAt: new Date() },
  });
  if (!res.count) return NextResponse.json({ error: "Kutilayotgan so‘rov yo‘q" }, { status: 404 });
  await audit(session.userId, "PLAN_REQUEST_CANCEL", "Center", center.id, {});
  return NextResponse.json({ ok: true });
}
