import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { passwordProblem } from "@/lib/passwords";
import { audit } from "@/lib/audit";

/** O'quvchi o'z parolini almashtiradi (joriy parolni tasdiqlash bilan). */
export async function POST(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const current = typeof body.current_password === "string" ? body.current_password : "";
    const next = typeof body.new_password === "string" ? body.new_password : "";

    const weak = passwordProblem(next);
    if (weak) {
      return NextResponse.json({ error: weak }, { status: 400 });
    }

    const valid = await verifyPassword(current, student.user.password);
    if (!valid) {
      return NextResponse.json({ error: "Joriy parol noto'g'ri" }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: student.user.id },
      data: { password: await hashPassword(next) },
    });

    await audit(student.user.id, "PASSWORD_CHANGE", "User", student.user.id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Mobile password change error:", error);
    return NextResponse.json({ error: "Parolni o'zgartirishda xatolik yuz berdi" }, { status: 500 });
  }
}
