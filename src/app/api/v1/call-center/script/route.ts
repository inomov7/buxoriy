import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { DEFAULT_SALES_SCRIPT, parseCriteria } from "@/lib/call-qa";

/** Operatorlar uchun sotuv skripti va qo‘ng‘iroq baholash mezonlari (super admin Avtomatlashtirish sahifasida yozadi). */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const s = await prisma.centerSettings.findFirst({ select: { salesScript: true, callQaCriteria: true, centerName: true } });
  return NextResponse.json({
    script: s?.salesScript?.trim() || DEFAULT_SALES_SCRIPT,
    custom: Boolean(s?.salesScript?.trim()),
    centerName: s?.centerName ?? "",
    criteria: parseCriteria(s?.callQaCriteria),
  });
}
