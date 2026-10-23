import { NextRequest, NextResponse } from "next/server";
import { getMobileAccount, getMobileStudent } from "@/lib/mobile-auth";
import { systemPrisma } from "@/lib/db";

/** Joriy ilova foydalanuvchisi (o‘quvchi yoki ota-ona) va uning o‘quv markazi (brend bilan). */
export async function GET(req: NextRequest) {
  try {
    const account = await getMobileAccount(req);
    if (!account) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }
    const student = account.role === "student" ? await getMobileStudent(req) : null;
    if (account.role === "student" && !student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }
    const center = account.user.centerId
      ? await systemPrisma.center.findUnique({
          where: { id: account.user.centerId },
          select: { id: true, name: true, code: true, city: true, logoUrl: true, brandColor: true },
        })
      : null;

    return NextResponse.json({
      user: {
        id: student?.id ?? account.user.id,
        first_name: account.user.firstName,
        last_name: account.user.lastName,
        phone: account.user.phone,
        avatar_url: account.user.avatar,
        role: account.role,
        is_approved: true,
        created_at: (student?.createdAt ?? account.user.createdAt).toISOString(),
        center,
      },
    });
  } catch (error) {
    console.error("Auth me error:", error);
    return NextResponse.json({ error: "Foydalanuvchi ma'lumotlarini olishda xatolik" }, { status: 500 });
  }
}
