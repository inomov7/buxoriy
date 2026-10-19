import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    return NextResponse.json({
      user: {
        id: student.id,
        first_name: student.user.firstName,
        last_name: student.user.lastName,
        phone: student.user.phone,
        avatar_url: student.user.avatar,
        role: "student",
        is_approved: true,
        created_at: student.createdAt.toISOString(),
      },
    });
  } catch (error: any) {
    console.error("Auth me error:", error);
    return NextResponse.json(
      { error: "Foydalanuvchi ma'lumotlarini olishda xatolik" },
      { status: 500 }
    );
  }
}
