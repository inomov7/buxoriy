import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth";
import { deleteStudentAccount } from "@/lib/account";
import { loginBlocked, loginFailed } from "@/lib/rate-limit";
import { normalizePhone } from "@/lib/password-reset";

/** Veb-sahifa orqali hisobni o'chirish (Google Play talabi: ilovasiz ham o'chirish imkoni). */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const phone = normalizePhone(body.phone);
    const password = typeof body.password === "string" ? body.password : "";
    if (!phone || !password) {
      return NextResponse.json({ error: "Telefon raqam va parolni kiriting" }, { status: 400 });
    }

    const blocked = loginBlocked(req, phone);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 429 });

    const user = await prisma.user.findFirst({ where: { phone, isActive: true, role: "STUDENT" } });
    if (!user || !(await verifyPassword(password, user.password))) {
      loginFailed(req, phone);
      return NextResponse.json({ error: "Telefon raqam yoki parol noto'g'ri" }, { status: 401 });
    }

    await deleteStudentAccount(user.id, "web");
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Web account delete error:", error);
    return NextResponse.json({ error: "Hisobni o'chirishda xatolik yuz berdi" }, { status: 500 });
  }
}
