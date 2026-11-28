import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { isSmsConfigured } from "@/lib/sms";

const MODES = ["off", "round_robin", "least_loaded"];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Lidlarni qabul qilish qoidalari va operatorlar ro‘yxati. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const s = await getCenterSettings();
  const operators = await prisma.callCenterOperator.findMany({
    where: { user: { isActive: true, role: "CALL_CENTER" } },
    select: { id: true, user: { select: { firstName: true, lastName: true } } },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({
    rules: {
      assignMode: s.leadAssignMode,
      operatorIds: Array.isArray(s.leadAssignOperatorIds) ? s.leadAssignOperatorIds : [],
      slaMinutes: s.leadSlaMinutes,
      reassignMinutes: s.leadReassignMinutes,
      workStart: s.leadWorkStart,
      workEnd: s.leadWorkEnd,
      autoReply: s.leadAutoReply,
      autoReplyText: s.leadAutoReplyText ?? "",
      waitlistAutoOffer: s.waitlistAutoOffer,
      waitlistOfferText: s.waitlistOfferText ?? "",
    },
    operators: operators.map((o) => ({ id: o.id, name: `${o.user.firstName} ${o.user.lastName}`.trim() })),
    smsConfigured: isSmsConfigured(),
  });
}

export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
  const s = await getCenterSettings();
  const data: Record<string, unknown> = {};
  if (b.assignMode !== undefined) {
    if (!MODES.includes(b.assignMode)) return NextResponse.json({ error: "Biriktirish usuli noto‘g‘ri" }, { status: 400 });
    data.leadAssignMode = b.assignMode;
  }
  if (b.operatorIds !== undefined) {
    if (!Array.isArray(b.operatorIds) || b.operatorIds.some((x: unknown) => typeof x !== "string")) return NextResponse.json({ error: "Operatorlar ro‘yxati noto‘g‘ri" }, { status: 400 });
    // Faqat shu markaz operatorlari (prisma markaz bo‘yicha cheklangan)
    const valid = await prisma.callCenterOperator.findMany({ where: { id: { in: b.operatorIds } }, select: { id: true } });
    data.leadAssignOperatorIds = valid.map((v) => v.id);
  }
  const int = (v: unknown, min: number, max: number, label: string) => {
    const n = Math.round(Number(v));
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label}: ${min}–${max}`);
    return n;
  };
  try {
    if (b.slaMinutes !== undefined) data.leadSlaMinutes = int(b.slaMinutes, 1, 240, "Ogohlantirish (daqiqa)");
    if (b.reassignMinutes !== undefined) data.leadReassignMinutes = int(b.reassignMinutes, 2, 1440, "Qayta biriktirish (daqiqa)");
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  const sla = (data.leadSlaMinutes as number) ?? s.leadSlaMinutes;
  const re = (data.leadReassignMinutes as number) ?? s.leadReassignMinutes;
  if (re <= sla) return NextResponse.json({ error: "Qayta biriktirish vaqti ogohlantirishdan katta bo‘lishi kerak" }, { status: 400 });
  for (const [k, f] of [["workStart", "leadWorkStart"], ["workEnd", "leadWorkEnd"]] as const) {
    if (b[k] !== undefined) {
      if (typeof b[k] !== "string" || !HHMM.test(b[k])) return NextResponse.json({ error: "Ish vaqti SS:DD ko‘rinishida" }, { status: 400 });
      data[f] = b[k];
    }
  }
  if (((data.leadWorkStart as string) ?? s.leadWorkStart) >= ((data.leadWorkEnd as string) ?? s.leadWorkEnd)) {
    return NextResponse.json({ error: "Ish vaqti boshlanishi tugashidan oldin bo‘lishi kerak" }, { status: 400 });
  }
  for (const [k, f] of [["autoReply", "leadAutoReply"], ["waitlistAutoOffer", "waitlistAutoOffer"]] as const) {
    if (b[k] !== undefined) data[f] = b[k] === true;
  }
  for (const [k, f] of [["autoReplyText", "leadAutoReplyText"], ["waitlistOfferText", "waitlistOfferText"]] as const) {
    if (b[k] !== undefined) data[f] = typeof b[k] === "string" ? b[k].trim().slice(0, 480) || null : null;
  }
  if ((data.leadAutoReply ?? s.leadAutoReply) && !((data.leadAutoReplyText as string | null | undefined) ?? s.leadAutoReplyText)) {
    return NextResponse.json({ error: "Avtomatik SMS matnini yozing" }, { status: 400 });
  }
  if ((data.waitlistAutoOffer ?? s.waitlistAutoOffer) && !((data.waitlistOfferText as string | null | undefined) ?? s.waitlistOfferText)) {
    return NextResponse.json({ error: "Taklif SMS matnini yozing" }, { status: 400 });
  }
  await prisma.centerSettings.update({ where: { id: s.id }, data });
  await audit(session.userId, "LEAD_RULES_UPDATE", "CenterSettings", s.id, { newValue: data });
  return NextResponse.json({ ok: true });
}
