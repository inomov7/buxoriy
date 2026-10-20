import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { reset as resetLimit } from "@/lib/rate-limit";
import { passwordProblem } from "@/lib/passwords";
import { revokeUserSessions } from "@/lib/sessions";
import { codeMatches, MAX_CODE_ATTEMPTS, normalizePhone } from "@/lib/password-reset";

const INVALID = "Kod noto'g'ri yoki muddati o'tgan";

/** 2-qadam: kodni tekshirib, yangi parol o'rnatish. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const phone = normalizePhone(body.phone);
    const code = typeof body.code === "string" ? body.code.replace(/\D/g, "") : "";
    const newPassword = typeof body.new_password === "string" ? body.new_password : "";

    if (!phone || code.length !== 6) {
      return NextResponse.json({ error: INVALID }, { status: 400 });
    }
    const weak = passwordProblem(newPassword);
    if (weak) return NextResponse.json({ error: weak }, { status: 400 });

    const user = await prisma.user.findFirst({ where: { phone, isActive: true }, select: { id: true } });
    const pending = user
      ? await prisma.passwordReset.findFirst({
          where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
        })
      : null;

    if (!user || !pending || pending.attempts >= MAX_CODE_ATTEMPTS) {
      return NextResponse.json({ error: INVALID }, { status: 400 });
    }

    if (!codeMatches(code, pending.codeHash)) {
      const attempts = pending.attempts + 1;
      await prisma.passwordReset.update({
        where: { id: pending.id },
        data: { attempts, ...(attempts >= MAX_CODE_ATTEMPTS ? { usedAt: new Date() } : {}) },
      });
      const left = MAX_CODE_ATTEMPTS - attempts;
      return NextResponse.json(
        { error: left > 0 ? `Kod noto'g'ri. Yana ${left} ta urinish qoldi` : "Urinishlar tugadi. Yangi kod so'rang" },
        { status: 400 }
      );
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        // Parol tiklanganda boshqa qurilmalardagi eski sessiyalar ham yopiladi
        data: { password: await hashPassword(newPassword), sessionVersion: { increment: 1 } },
      }),
      prisma.passwordReset.update({ where: { id: pending.id }, data: { usedAt: new Date() } }),
    ]);
    resetLimit(`login:phone:${phone}`);
    await revokeUserSessions(user.id, "password", user.id);
    await audit(user.id, "PASSWORD_RESET", "User", user.id, { newValue: { via: "sms" } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Password reset confirm error:", error);
    return NextResponse.json({ error: "Parolni tiklashda xatolik yuz berdi" }, { status: 500 });
  }
}
