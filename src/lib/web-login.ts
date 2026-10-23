import { NextRequest, NextResponse } from "next/server";
import type { User } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { createToken } from "@/lib/auth";
import { loginSucceeded } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { openSession, SessionLimitError } from "@/lib/sessions";
import type { CenterChoice } from "@/lib/login-accounts";

/**
 * CRM'ga kirishning yakuniy qismi: sessiya, token, cookie va yo‘naltirish.
 * Parol bilan to‘g‘ridan-to‘g‘ri yoki ikki bosqichli kod tasdiqlangandan keyin chaqiriladi.
 */
export async function finishWebLogin(request: NextRequest, user: User, center: CenterChoice | null) {
  const normalizedPhone = user.phone;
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
      centerId: user.centerId,
    });

    loginSucceeded(normalizedPhone);
    await audit(user.id, "LOGIN", "User", user.id, { newValue: { role: user.role, channel: "web" } });

    // Update last login
    await systemPrisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Determine redirect path based on role
    const redirectPaths: Record<string, string> = {
      CREATOR: "/creator",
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
      center,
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

    const isHttps =
      request.nextUrl.protocol === "https:" ||
      request.headers.get("x-forwarded-proto") === "https";

    response.cookies.set("auth-token", token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: "/",
    });

    return response;
}
