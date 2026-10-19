import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { sendSms, smsStatusLabel } from "@/lib/sms";
import { audit } from "@/lib/audit";

/** CRM'dan bitta raqamga SMS (masalan, yangi hisob login/parolini yuborish). */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const phone = typeof body.phone === "string" ? body.phone : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const purpose = typeof body.purpose === "string" ? body.purpose.slice(0, 40) : "manual";
  if (!phone || !message || message.length > 800) {
    return NextResponse.json({ error: "Telefon va xabar matni kiritilishi shart" }, { status: 400 });
  }

  const result = await sendSms(phone, message, { purpose, sentById: session.userId });
  await audit(session.userId, "SMS_SEND", "Sms", phone, { newValue: { phone, purpose, status: result.status } });
  return NextResponse.json(
    { success: result.status === "SENT", status: smsStatusLabel(result.status), error: result.error },
    { status: result.status === "FAILED" ? 502 : 200 }
  );
}
