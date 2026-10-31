import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { sendSms } from "@/lib/sms";

type Params = { params: Promise<{ id: string }> };

/**
 * { action: "notify" } — "joy bo‘shadi" SMS'i (holat NOTIFIED);
 * { status: "ENROLLED" | "CANCELLED" | "WAITING" } — holatni o‘zgartirish.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  const entry = await prisma.waitlistEntry.findUnique({ where: { id } });
  if (!entry) return NextResponse.json({ error: "Yozuv topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));

  if (body.action === "notify") {
    const [{ centerName, phone }, course, group] = await Promise.all([
      getCenterSettings(),
      entry.courseId ? prisma.course.findUnique({ where: { id: entry.courseId }, select: { name: true } }) : null,
      entry.groupId ? prisma.group.findUnique({ where: { id: entry.groupId }, select: { name: true } }) : null,
    ]);
    const what = group?.name ?? course?.name ?? "kurs";
    const r = await sendSms(entry.phone, `${centerName}: ${entry.name}, ${what} guruhida joy bo‘shadi! Yozilish uchun: ${phone || "markazga qo‘ng‘iroq qiling"}.`, {
      purpose: "waitlist",
      sentById: session.userId,
    });
    await prisma.waitlistEntry.update({ where: { id }, data: { status: "NOTIFIED", notifiedAt: new Date() } });
    await audit(session.userId, "WAITLIST_NOTIFY", "WaitlistEntry", id, { newValue: { sms: r.status } });
    return NextResponse.json({ ok: true, sms: r.status });
  }

  const status = body.status;
  if (!["ENROLLED", "CANCELLED", "WAITING"].includes(status)) return NextResponse.json({ error: "Holat noto‘g‘ri" }, { status: 400 });
  await prisma.waitlistEntry.update({ where: { id }, data: { status } });
  await audit(session.userId, "WAITLIST_STATUS", "WaitlistEntry", id, { oldValue: { status: entry.status }, newValue: { status } });
  return NextResponse.json({ ok: true });
}
