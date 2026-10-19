import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { verifyPassword } from "@/lib/auth";
import { deleteStudentAccount } from "@/lib/account";

/** Ilova ichidan hisobni o'chirish — parol bilan tasdiqlanadi. */
export async function DELETE(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const password = typeof body.password === "string" ? body.password : "";
    if (!(await verifyPassword(password, student.user.password))) {
      return NextResponse.json({ error: "Parol noto'g'ri" }, { status: 400 });
    }

    await deleteStudentAccount(student.user.id, "app");
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Account delete error:", error);
    return NextResponse.json({ error: "Hisobni o'chirishda xatolik yuz berdi" }, { status: 500 });
  }
}
