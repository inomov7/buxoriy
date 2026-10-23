import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { verifyOtp } from "@/lib/two-factor";
import { finishWebLogin } from "@/lib/web-login";
import { isCenterActive } from "@/lib/tenant";

/** Ikki bosqichli kirish, 2-qadam: { otpToken, code } — kod to‘g‘ri bo‘lsa sessiya ochiladi. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const otpToken = typeof body.otpToken === "string" ? body.otpToken : "";
  const code = typeof body.code === "string" ? body.code : "";
  if (!otpToken || !code) return NextResponse.json({ success: false, error: "Kodni kiriting" }, { status: 400 });

  const result = await verifyOtp(otpToken, code);
  if ("error" in result) return NextResponse.json({ success: false, error: result.error }, { status: 400 });

  const user = await systemPrisma.user.findUnique({ where: { id: result.userId } });
  if (!user?.isActive || !(await isCenterActive(user.centerId))) {
    return NextResponse.json({ success: false, error: "Hisob faol emas" }, { status: 403 });
  }
  const center = user.centerId
    ? await systemPrisma.center.findUnique({ where: { id: user.centerId }, select: { id: true, name: true, code: true, city: true } })
    : null;
  return finishWebLogin(request, user, center);
}
