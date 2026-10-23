import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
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

    // Raqamning barcha markazlardagi hisoblari bitta kod bilan tiklanadi
    const users = await systemPrisma.user.findMany({ where: { phone, isActive: true }, select: { id: true } });
    const pending = users.length
      ? await systemPrisma.passwordReset.findFirst({
          where: { userId: { in: users.map((u) => u.id) }, usedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
        })
      : null;

    if (!pending || pending.attempts >= MAX_CODE_ATTEMPTS) {
      return NextResponse.json({ error: INVALID }, { status: 400 });
    }

    if (!codeMatches(code, pending.codeHash)) {
      const attempts = pending.attempts + 1;
      // Urinishlar shu kod bilan yaratilgan barcha yozuvlarda birga hisoblanadi
      await systemPrisma.passwordReset.updateMany({
        where: { codeHash: pending.codeHash, usedAt: null },
        data: { attempts, ...(attempts >= MAX_CODE_ATTEMPTS ? { usedAt: new Date() } : {}) },
      });
      const left = MAX_CODE_ATTEMPTS - attempts;
      return NextResponse.json(
        { error: left > 0 ? `Kod noto'g'ri. Yana ${left} ta urinish qoldi` : "Urinishlar tugadi. Yangi kod so'rang" },
        { status: 400 }
      );
    }

    const resets = await systemPrisma.passwordReset.findMany({
      where: { codeHash: pending.codeHash, usedAt: null, userId: { in: users.map((u) => u.id) } },
      select: { id: true, userId: true },
    });
    const userIds = [...new Set(resets.map((r) => r.userId))];
    const hashed = await hashPassword(newPassword);
    await systemPrisma.$transaction([
      systemPrisma.user.updateMany({
        where: { id: { in: userIds } },
        // Parol tiklanganda boshqa qurilmalardagi eski sessiyalar ham yopiladi
        data: { password: hashed, sessionVersion: { increment: 1 } },
      }),
      systemPrisma.passwordReset.updateMany({ where: { id: { in: resets.map((r) => r.id) } }, data: { usedAt: new Date() } }),
    ]);
    resetLimit(`login:phone:${phone}`);
    for (const id of userIds) {
      await revokeUserSessions(id, "password", id);
      await audit(id, "PASSWORD_RESET", "User", id, { newValue: { via: "sms", accounts: userIds.length } });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Password reset confirm error:", error);
    return NextResponse.json({ error: "Parolni tiklashda xatolik yuz berdi" }, { status: 500 });
  }
}
