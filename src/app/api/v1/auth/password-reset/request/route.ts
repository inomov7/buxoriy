import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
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

    // Bitta raqam bir nechta o‘quv markazida hisob bo‘lishi mumkin — kod barchasi uchun amal qiladi
    const users = await systemPrisma.user.findMany({
      where: { phone, isActive: true },
      select: { id: true },
    });

    // Raqam tizimda bor-yo'qligini oshkor qilmaymiz — javob har doim bir xil
    if (users.length > 0) {
      const ids = users.map((u) => u.id);
      await systemPrisma.passwordReset.updateMany({
        where: { userId: { in: ids }, usedAt: null },
        data: { usedAt: new Date() },
      });
      const { code, hash, expiresAt } = newResetCode();
      await systemPrisma.passwordReset.createMany({
        data: ids.map((userId) => ({ userId, codeHash: hash, expiresAt })),
      });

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
