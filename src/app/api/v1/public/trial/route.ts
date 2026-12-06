import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { checkLimit, clientIp, hit } from "@/lib/rate-limit";
import { trialSlots } from "@/lib/trial-slots";
import { afterNewLead } from "@/lib/lead-routing";

/**
 * Sinov darsiga yozilish (markaz sahifasidan): { center_code, groupId, at, name, phone }.
 * Vaqt haqiqiy dars vaqti va guruhda joy bo‘lishi tekshiriladi; lead "Sinov darsi" holatida, operatorlarga xabar.
 */
export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  const key = `trial:${ip}`;
  if (checkLimit(key, 5).blocked) return NextResponse.json({ error: "Juda ko‘p urinish — keyinroq qayta urining" }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  const digits = typeof body.phone === "string" ? body.phone.replace(/\D/g, "") : "";
  const local = digits.startsWith("998") ? digits.slice(3) : digits;
  if (name.length < 2 || local.length !== 9) return NextResponse.json({ error: "Ism va telefon raqamini to‘g‘ri kiriting" }, { status: 400 });
  const phone = `+998${local}`;
  const center = await systemPrisma.center.findFirst({ where: { code: String(body.center_code ?? "").toUpperCase(), status: "ACTIVE" }, select: { id: true } });
  if (!center) return NextResponse.json({ error: "O‘quv markazi topilmadi" }, { status: 404 });
  hit(key, 60 * 60_000);

  const slot = (await trialSlots(center.id)).find((s) => s.groupId === body.groupId && s.at === body.at);
  if (!slot) return NextResponse.json({ error: "Bu vaqt endi mavjud emas — boshqasini tanlang" }, { status: 409 });
  const group = await systemPrisma.group.findUnique({ where: { id: slot.groupId }, select: { name: true, courseId: true, course: { select: { name: true } } } });
  const at = new Date(slot.at);
  const when = at.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  const existing = await systemPrisma.lead.findFirst({ where: { centerId: center.id, phone }, orderBy: { createdAt: "desc" }, select: { id: true, status: true } });
  const note = `Sinov darsi: ${group?.name} · ${when} (markaz sahifasidan)`;
  if (existing && !["PAID", "REJECTED"].includes(existing.status)) {
    await systemPrisma.lead.update({ where: { id: existing.id }, data: { status: "TRIAL_LESSON", statusChangedAt: new Date(), nextContactDate: at, courseId: group?.courseId, note } });
  } else {
    const lead = await systemPrisma.lead.create({
      data: { centerId: center.id, name, phone, source: "WEBSITE", status: "TRIAL_LESSON", courseId: group?.courseId, nextContactDate: at, note },
      select: { id: true },
    });
    void afterNewLead(lead.id).catch(() => 0);
  }
  const staff = await systemPrisma.user.findMany({ where: { centerId: center.id, isActive: true, role: { in: ["CALL_CENTER", "OWNER"] } }, select: { id: true } });
  await notifyUsers(staff.map((s) => s.id), { type: "NEW_LEAD", title: "Sinov darsiga yozilish", body: `${name} · ${phone} — ${group?.course.name}, ${when}` }).catch(() => 0);
  return NextResponse.json({ ok: true, group: group?.name, at: slot.at });
}
