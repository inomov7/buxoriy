import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { createPlan, InstallmentError, installmentState } from "@/lib/installments";

/** Bo‘lib to‘lash rejalari: ?status=ACTIVE|COMPLETED|CANCELLED|ALL (standart — faol). */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const st = req.nextUrl.searchParams.get("status") ?? "ACTIVE";
  if (!["ACTIVE", "COMPLETED", "CANCELLED", "ALL"].includes(st)) return NextResponse.json({ error: "status: ACTIVE | COMPLETED | CANCELLED | ALL" }, { status: 400 });
  const plans = await prisma.installmentPlan.findMany({
    where: st === "ALL" ? {} : { status: st as "ACTIVE" | "COMPLETED" | "CANCELLED" },
    orderBy: { createdAt: "desc" },
    take: 300,
    include: {
      installments: { orderBy: { seq: "asc" } },
      course: { select: { name: true } },
      student: { select: { id: true, parentPhone: true, user: { select: { firstName: true, lastName: true, phone: true } } } },
    },
  });
  const now = new Date();
  return NextResponse.json(
    plans.map((p) => {
      const items = p.installments.map((x) => ({ id: x.id, seq: x.seq, dueDate: x.dueDate, amount: x.amount, paidAmount: x.paidAmount, paidAt: x.paidAt, state: installmentState(x, now) }));
      const paid = items.reduce((a, x) => a + x.paidAmount, 0);
      return {
        id: p.id,
        status: p.status,
        student: { id: p.student.id, name: `${p.student.user.firstName} ${p.student.user.lastName}`.trim(), phone: p.student.user.phone, parentPhone: p.student.parentPhone },
        course: p.course.name,
        total: p.total,
        months: p.months,
        paid,
        left: p.total - paid,
        overdue: items.filter((x) => x.state === "OVERDUE").reduce((a, x) => a + x.amount - x.paidAmount, 0),
        next: items.find((x) => x.state !== "PAID") ?? null,
        items,
        note: p.note,
        createdAt: p.createdAt,
      };
    })
  );
}

/** Yangi reja: { studentId, courseId, groupId?, total, parts, months, firstDate (YYYY-MM-DD), intervalDays?, note? }. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
  try {
    const plan = await createPlan({
      studentId: String(b.studentId ?? ""),
      courseId: String(b.courseId ?? ""),
      groupId: typeof b.groupId === "string" && b.groupId ? b.groupId : null,
      total: Math.round(Number(b.total)),
      parts: Math.round(Number(b.parts)),
      months: Math.round(Number(b.months ?? 1)),
      firstDate: /^\d{4}-\d{2}-\d{2}$/.test(String(b.firstDate)) ? new Date(`${b.firstDate}T09:00:00+05:00`) : new Date(NaN),
      intervalDays: Math.round(Number(b.intervalDays ?? 30)),
      note: typeof b.note === "string" ? b.note.trim() : null,
      userId: session.userId,
    });
    await audit(session.userId, "INSTALLMENT_PLAN_CREATE", "InstallmentPlan", plan.id, { newValue: { total: plan.total, parts: plan.installments.length } });
    return NextResponse.json({ ok: true, id: plan.id }, { status: 201 });
  } catch (e) {
    if (e instanceof InstallmentError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
