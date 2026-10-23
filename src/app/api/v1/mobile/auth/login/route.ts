import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { createToken } from "@/lib/auth";
import { lookupLogin, LOGIN_MESSAGES } from "@/lib/login-accounts";
import { loginBlocked, loginFailed, loginSucceeded } from "@/lib/rate-limit";
import { audit } from "@/lib/audit";
import { openSession, SessionLimitError } from "@/lib/sessions";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawPhone = body.phone || "";
    const password = body.password || "";

    // Normalize phone number: e.g. "+998 95 100 10 01" -> "+998951001001"
    let cleanPhone = rawPhone.replace(/[^\d+]/g, "");
    if (!cleanPhone.startsWith("+")) {
      if (cleanPhone.startsWith("998")) {
        cleanPhone = "+" + cleanPhone;
      } else {
        cleanPhone = "+998" + cleanPhone;
      }
    }

    if (!cleanPhone || !password) {
      return NextResponse.json(
        { error: "Telefon raqam va parol kiritilishi shart" },
        { status: 400 }
      );
    }

    const blocked = loginBlocked(req, cleanPhone);
    if (blocked) {
      return NextResponse.json({ error: blocked }, { status: 429 });
    }

    const rawTrimmed = rawPhone.trim();
    const phoneNoPlus = cleanPhone.replace("+", "");

    // O‘quvchi bir nechta markazda o‘qishi mumkin — raqam va parol mos hisoblardan markaz tanlanadi
    const found = await lookupLogin({
      phones: [cleanPhone, phoneNoPlus, rawTrimmed],
      password,
      // Ota-ona ham shu ilovadan kiradi (farzandlari kabineti)
      roles: ["STUDENT", "PARENT"],
      centerId: typeof body.center_id === "string" ? body.center_id : null,
    });
    if (found.kind === "invalid") {
      loginFailed(req, cleanPhone);
      return NextResponse.json({ error: LOGIN_MESSAGES.invalid }, { status: 401 });
    }
    if (found.kind === "blocked" || found.kind === "suspended") {
      return NextResponse.json({ error: LOGIN_MESSAGES[found.kind] }, { status: 403 });
    }
    if (found.kind === "choose") {
      // Token berilmaydi: ilova markazni tanlatib, center_id bilan qayta yuboradi
      return NextResponse.json({ need_center: true, centers: found.centers });
    }
    const user = found.user;

    const isParent = user.role === "PARENT";
    // Ensure student record exists
    const student = isParent
      ? null
      : ((await systemPrisma.student.findUnique({ where: { userId: user.id } })) ??
        (await systemPrisma.student.create({ data: { userId: user.id } })));

    // Har bir telefon — alohida sessiya (chegara to'lgan bo'lsa siyosatga ko'ra)
    let sid: string;
    try {
      sid = await openSession(user, req, "mobile");
    } catch (e) {
      if (e instanceof SessionLimitError) {
        return NextResponse.json({ error: e.message }, { status: 409 });
      }
      throw e;
    }

    loginSucceeded(cleanPhone);
    await audit(user.id, "LOGIN", "User", user.id, { newValue: { role: user.role, channel: "mobile" } });

    // Update lastLoginAt
    await systemPrisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Create JWT token
    const token = await createToken({
      userId: user.id,
      phone: user.phone,
      role: isParent ? "parent" : "student",
      firstName: user.firstName,
      lastName: user.lastName,
      sv: user.sessionVersion,
      sid,
      centerId: user.centerId,
    });

    // Response matching Flutter User model
    const userResponse = {
      id: student?.id ?? user.id,
      first_name: user.firstName,
      last_name: user.lastName,
      phone: user.phone,
      avatar_url: user.avatar,
      role: isParent ? "parent" : "student",
      is_approved: true,
      created_at: user.createdAt.toISOString(),
      center: found.center,
    };

    return NextResponse.json({
      access_token: token,
      refresh_token: token,
      user: userResponse,
    });
  } catch (error: any) {
    console.error("Mobile login error:", error);
    return NextResponse.json(
      { error: "Tizimga kirishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
