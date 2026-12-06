import { NextRequest, NextResponse } from "next/server";
import { lookupLogin, LOGIN_MESSAGES } from "@/lib/login-accounts";
import { loginSchema } from "@/schemas/auth";
import { loginBlocked, loginFailed } from "@/lib/rate-limit";
import { finishWebLogin } from "@/lib/web-login";
import { issueOtp } from "@/lib/two-factor";
import { serverErrorReason } from "@/lib/server-error";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Raqam istalgan ko'rinishda kiritilishi mumkin: "90 123 45 67", "+998 (90) 123-45-67", "998901234567"
    if (typeof body?.phone === "string") {
      const digits = body.phone.replace(/\D/g, "");
      body.phone = `+${digits.length === 9 ? `998${digits}` : digits}`;
    }

    // Validate input
    const result = loginSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error.issues?.[0]?.message || "Noto'g'ri ma'lumot kiritildi",
        },
        { status: 400 }
      );
    }

    const { phone, password } = result.data;

    // Normalize phone number
    const normalizedPhone = phone.startsWith("+") ? phone : `+${phone}`;

    const blocked = loginBlocked(request, normalizedPhone);
    if (blocked) {
      return NextResponse.json({ success: false, error: blocked }, { status: 429 });
    }

    // Bir raqam bir nechta markazda xodim bo‘lishi mumkin — paroli mos hisoblar orasidan tanlanadi
    const found = await lookupLogin({
      phones: [normalizedPhone],
      password,
      roles: ["CREATOR", "OWNER", "CALL_CENTER", "TEACHER", "STUDENT"],
      centerId: typeof body.centerId === "string" ? body.centerId : null,
    });
    if (found.kind === "invalid") {
      loginFailed(request, normalizedPhone);
      return NextResponse.json({ success: false, error: LOGIN_MESSAGES.invalid }, { status: 401 });
    }
    if (found.kind === "blocked" || found.kind === "suspended") {
      return NextResponse.json({ success: false, error: LOGIN_MESSAGES[found.kind] }, { status: 403 });
    }
    if (found.kind === "choose") {
      return NextResponse.json({ success: false, needCenter: true, centers: found.centers });
    }
    const user = found.user;

    if (user.role === "STUDENT" || user.role === "PARENT") {
      return NextResponse.json(
        {
          success: false,
          error: "O'quvchilar CRM boshqaruv paneliga emas, mobil ilova orqali kirishlari lozim.",
        },
        { status: 403 }
      );
    }

    if (user.twoFactorEnabled) {
      // Ikki bosqichli kirish: kod Telegram yoki SMS orqali, sessiya kod tasdiqlangach ochiladi
      const otp = await issueOtp(user);
      if (otp) {
        return NextResponse.json({ success: false, needOtp: true, otpToken: otp.otpToken, channel: otp.channel });
      }
      console.warn(`2FA yoqilgan, lekin kod yuborish kanali yo‘q: ${user.id}`);
    }

    return finishWebLogin(request, user, found.center);
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      {
        success: false,
        error: serverErrorReason(error),
      },
      { status: 500 }
    );
  }
}
