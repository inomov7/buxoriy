import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyPassword, createToken } from "@/lib/auth";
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

    // Find user in DB with flexible phone formats
    const user = await prisma.user.findFirst({
      where: {
        isActive: true,
        role: "STUDENT",
        OR: [
          { phone: cleanPhone },
          { phone: phoneNoPlus },
          { phone: rawTrimmed },
        ],
      },
      include: {
        student: {
          include: {
            groupStudents: {
              where: { isActive: true },
              include: { group: true },
            },
          },
        },
      },
    });

    if (!user) {
      loginFailed(req, cleanPhone);
      return NextResponse.json(
        { error: "Telefon raqam yoki parol noto'g'ri" },
        { status: 401 }
      );
    }

    // Verify password
    const isPasswordValid = await verifyPassword(password, user.password);
    if (!isPasswordValid) {
      loginFailed(req, cleanPhone);
      return NextResponse.json(
        { error: "Telefon raqam yoki parol noto'g'ri" },
        { status: 401 }
      );
    }

    // Ensure student record exists
    let student = user.student;
    if (!student) {
      student = await prisma.student.create({
        data: { userId: user.id },
        include: {
          groupStudents: {
            where: { isActive: true },
            include: { group: true },
          },
        },
      });
    }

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
    await audit(user.id, "LOGIN", "User", user.id, { newValue: { role: "STUDENT", channel: "mobile" } });

    // Update lastLoginAt
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Create JWT token
    const token = await createToken({
      userId: user.id,
      phone: user.phone,
      role: "student",
      firstName: user.firstName,
      lastName: user.lastName,
      sv: user.sessionVersion,
      sid,
    });

    // Response matching Flutter User model
    const userResponse = {
      id: student.id,
      first_name: user.firstName,
      last_name: user.lastName,
      phone: user.phone,
      avatar_url: user.avatar,
      role: "student",
      is_approved: true,
      created_at: user.createdAt.toISOString(),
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
