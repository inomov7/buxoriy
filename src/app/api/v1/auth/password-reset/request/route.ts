import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isSmsConfigured, sendSms } from "@/lib/sms";
import { checkLimit, clientIp, hit } from "@/lib/rate-limit";
import { newResetCode, normalizePhone } from "@/lib/password-reset";

const HOUR = 60 * 60 * 1000;
const GENERIC = "Agar raqam tizimda bo'lsa, unga tasdiqlash kodi yuborildi";

/** 1-qadam: telefon raqamiga 6 xonali kod yuborish (ilova va CRM uchun umumiy). */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const phone = normalizePhone(body.phone);
    if (!phone) {
      return NextResponse.json({ error: "Telefon raqam noto'g'ri" }, { status: 400 });
    }

    const ip = clientIp(req);
    const byPhone = checkLimit(`reset:phone:${phone}`, 3);
    const byIp = checkLimit(`reset:ip:${ip}`, 10);
    if (byPhone.blocked || byIp.blocked) {
      const wait = Math.max(byPhone.retryAfter, byIp.retryAfter);
      return NextResponse.json(
        { error: `Juda ko'p so'rov. ${Math.ceil(wait / 60)} daqiqadan so'ng urinib ko'ring` },
        { status: 429 }
      );
    }
    hit(`reset:phone:${phone}`, HOUR);
    hit(`reset:ip:${ip}`, HOUR);

    const dryRun = process.env.SMS_DRY_RUN === "1";
    if (!isSmsConfigured() && !dryRun) {
      return NextResponse.json(
        { error: "SMS xizmati hali ulanmagan. Parolni tiklash uchun o'quv markaziga murojaat qiling" },
        { status: 503 }
      );
    }

    const user = await prisma.user.findFirst({
      where: { phone, isActive: true },
      select: { id: true },
    });

    // Raqam tizimda bor-yo'qligini oshkor qilmaymiz — javob har doim bir xil
    if (user) {
      await prisma.passwordReset.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      const { code, hash, expiresAt } = newResetCode();
      await prisma.passwordReset.create({ data: { userId: user.id, codeHash: hash, expiresAt } });

      const text = `Alif Academy: parolni tiklash kodi ${code}. Kod 10 daqiqa amal qiladi. Uni hech kimga bermang.`;
      if (dryRun && !isSmsConfigured()) {
        console.log(`[SMS_DRY_RUN] ${phone}: ${text}`);
      } else {
        await sendSms(phone, text, { purpose: "password_reset" });
      }
    }

    return NextResponse.json({ success: true, message: GENERIC });
  } catch (error) {
    console.error("Password reset request error:", error);
    return NextResponse.json({ error: "So'rovni bajarishda xatolik yuz berdi" }, { status: 500 });
  }
}
