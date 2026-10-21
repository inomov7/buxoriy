import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createToken, verifyPassword } from "@/lib/auth";
import { loginSchema } from "@/schemas/auth";
import { loginBlocked, loginFailed, loginSucceeded } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { openSession, SessionLimitError } from "@/lib/sessions";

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

    // Find user
    const user = await prisma.user.findUnique({
      where: { phone: normalizedPhone },
    });

    if (!user) {
      loginFailed(request, normalizedPhone);
      return NextResponse.json(
        {
          success: false,
          error: "Telefon raqami yoki parol noto'g'ri",
        },
        { status: 401 }
      );
    }

    // Check if user is active
    if (!user.isActive) {
      return NextResponse.json(
        {
          success: false,
          error: "Sizning hisobingiz bloklangan. Administrator bilan bog'laning.",
        },
        { status: 403 }
      );
    }

    // Verify password
    const isValid = await verifyPassword(password, user.password);
    if (!isValid) {
      loginFailed(request, normalizedPhone);
      return NextResponse.json(
        {
          success: false,
          error: "Telefon raqami yoki parol noto'g'ri",
        },
        { status: 401 }
      );
    }

    // Har bir kirish — alohida sessiya (chegara to'lgan bo'lsa siyosatga ko'ra)
    let sid: string;
    try {
      sid = await openSession(user, request, "web");
    } catch (e) {
      if (e instanceof SessionLimitError) {
        return NextResponse.json({ success: false, error: e.message }, { status: 409 });
      }
      throw e;
    }

    // Create JWT token
    const token = await createToken({
      userId: user.id,
      phone: user.phone,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
      sid,
    });

    loginSucceeded(normalizedPhone);
    await audit(user.id, "LOGIN", "User", user.id, { newValue: { role: user.role, channel: "web" } });

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Determine redirect path based on role
    const redirectPaths: Record<string, string> = {
      OWNER: "/owner",
      CALL_CENTER: "/call-center",
      TEACHER: "/teacher",
    };

    const redirectTo = redirectPaths[user.role] || "/login";

    // Set cookie
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    };

    const userData = {
      id: user.id,
      phone: user.phone,
      firstName: user.firstName,
      lastName: user.lastName,
      first_name: user.firstName,
      last_name: user.lastName,
      role: user.role,
      avatar: user.avatar,
      avatar_url: user.avatar,
    };

    // Set cookie and return JSON with tokens for mobile app compatibility
    const response = NextResponse.json({
      success: true,
      token,
      access_token: token,
      refresh_token: token,
      user: userData,
      data: {
        user: userData,
        token,
        redirectTo,
      },
    }, { headers: corsHeaders });

    response.cookies.set("auth-token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Serverda xatolik yuz berdi",
      },
      { status: 500 }
    );
  }
}
