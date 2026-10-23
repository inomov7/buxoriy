import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { ensureParentAccount } from "@/lib/parents";
import { sendSms } from "@/lib/sms";
import { telegramToUsers } from "@/lib/telegram";
import { getCenterSettings } from "@/lib/center";

type Params = { params: Promise<{ id: string }> };

/** O‘quvchining ota-onasi va ilovaga kirish hisobi. */
export async function GET(_req: NextRequest, { params }: Params) {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const student = await prisma.student.findFirst({
    where: { id: (await params).id },
    select: {
      parentName: true,
      parentPhone: true,
      parentLinks: { select: { parent: { select: { id: true, phone: true, firstName: true, lastName: true, lastLoginAt: true, isActive: true } } } },
    },
  });
  if (!student) return NextResponse.json({ error: "O‘quvchi topilmadi" }, { status: 404 });
  return NextResponse.json({
    parentName: student.parentName,
    parentPhone: student.parentPhone,
    accounts: student.parentLinks.map((l) => ({ ...l.parent, lastLoginAt: l.parent.lastLoginAt?.toISOString() ?? null })),
  });
}

/**
 * { phone, name?, resetPassword?, sendSms? } — ota-onani biriktiradi va ilova hisobini yaratadi.
 * Yangi parol javobda bir marta qaytadi (va so‘ralsa SMS bilan yuboriladi).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const result = await ensureParentAccount(id, {
    phone: typeof body.phone === "string" ? body.phone : "",
    name: typeof body.name === "string" ? body.name : null,
    resetPassword: body.resetPassword === true,
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  let sms: string | null = null;
  if (result.password && body.sendSms === true) {
    const { centerName } = await getCenterSettings();
    const text = `${centerName}: farzandingiz kabinetiga kirish uchun ilovani yuklab oling. Login: ${result.phone} Parol: ${result.password}`;
    sms = (await sendSms(result.phone, text, { purpose: "parent_access", sentById: session.userId })).status;
    await telegramToUsers([result.userId], text);
  }
  await audit(session.userId, result.created ? "PARENT_CREATE" : "PARENT_LINK", "Student", id, { newValue: { phone: result.phone } });
  return NextResponse.json({ ...result, sms });
}
