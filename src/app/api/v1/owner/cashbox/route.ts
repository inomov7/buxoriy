import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { shiftTotals } from "@/lib/cashbox";

const name = (u: { firstName: string; lastName: string } | null | undefined) => (u ? `${u.firstName} ${u.lastName}`.trim() : null);

/** Joriy smena (jonli tushum bilan) va oxirgi yopilgan smenalar. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const [current, history] = await Promise.all([
    prisma.cashShift.findFirst({ where: { closedAt: null }, orderBy: { openedAt: "desc" } }),
    prisma.cashShift.findMany({ where: { closedAt: { not: null } }, orderBy: { openedAt: "desc" }, take: 20 }),
  ]);
  const userIds = [...new Set([current, ...history].flatMap((s) => (s ? [s.openedById, s.closedById].filter((x): x is string => !!x) : [])))];
  const users = new Map((await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } })).map((u) => [u.id, u]));
  return NextResponse.json({
    current: current ? { ...current, openedBy: name(users.get(current.openedById)), totals: await shiftTotals(current) } : null,
    history: history.map((s) => ({
      ...s,
      openedBy: name(users.get(s.openedById)),
      closedBy: s.closedById ? name(users.get(s.closedById)) : null,
      difference: s.countedCash !== null && s.expectedCash !== null ? s.countedCash - s.expectedCash : null,
    })),
  });
}

/** { action: "open", openingCash } | { action: "close", countedCash, note? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const amount = (v: unknown) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 0 && n <= 10_000_000_000 ? n : null;
  };
  const open = await prisma.cashShift.findFirst({ where: { closedAt: null } });

  if (body.action === "open") {
    if (open) return NextResponse.json({ error: "Smena allaqachon ochiq — avval uni yoping" }, { status: 409 });
    const openingCash = amount(body.openingCash ?? 0);
    if (openingCash === null) return NextResponse.json({ error: "Boshlang‘ich naqd summani kiriting" }, { status: 400 });
    const shift = await prisma.cashShift.create({ data: { openedById: session.userId, openingCash } });
    await audit(session.userId, "CASH_SHIFT_OPEN", "CashShift", shift.id, { newValue: { openingCash } });
    return NextResponse.json({ id: shift.id }, { status: 201 });
  }

  if (body.action === "close") {
    if (!open) return NextResponse.json({ error: "Ochiq smena yo‘q" }, { status: 400 });
    const countedCash = amount(body.countedCash);
    if (countedCash === null) return NextResponse.json({ error: "Kassadagi naqd summani kiriting" }, { status: 400 });
    const now = new Date();
    const totals = await shiftTotals({ ...open, closedAt: now });
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) || null : null;
    await prisma.cashShift.update({
      where: { id: open.id },
      data: { closedAt: now, closedById: session.userId, countedCash, expectedCash: totals.expectedCash, note },
    });
    const difference = countedCash - totals.expectedCash;
    await audit(session.userId, "CASH_SHIFT_CLOSE", "CashShift", open.id, { newValue: { countedCash, expectedCash: totals.expectedCash, difference } });
    return NextResponse.json({ ok: true, expectedCash: totals.expectedCash, difference, totals });
  }
  return NextResponse.json({ error: "Amal noto‘g‘ri" }, { status: 400 });
}
