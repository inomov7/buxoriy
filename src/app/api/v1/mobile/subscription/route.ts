import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const sub = await prisma.subscription.findFirst({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
      include: { course: true },
    });

    const payments = await prisma.payment.findMany({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
    });

    const paymentsResponse = payments.map((p) => {
      let method = "click";
      if (p.provider === "PAYME") method = "payme";
      else if (p.provider === "BANK_CARD") method = "card";
      else if (p.provider === "CASH") method = "cash";
      else if (p.provider === "OTHER") method = "uzum";
      else if (p.provider === "CLICK") method = "click";

      let status = "success";
      if (p.status === "PENDING") status = "pending";
      // Ilova faqat pending/success/failed'ni biladi — qaytarilgan to‘lov to‘langan sanalmasin
      else if (p.status === "CANCELLED" || p.status === "REFUNDED") status = "failed";
      else if (p.status === "SUCCESS") status = "success";

      return {
        id: p.id,
        amount: p.amount,
        method,
        status,
        date: p.paidAt ? p.paidAt.toISOString() : p.createdAt.toISOString(),
        subscription_id: sub?.id || null,
      };
    });

    // Muzlatilgan abonement "tugagan" ko‘rinmasin (kunlar sanalmaydi, ochilganda qo‘shiladi)
    const isSubActive = sub ? (sub.status === "FROZEN" || (sub.status === "ACTIVE" && new Date(sub.endDate) > new Date())) : false;
    const subscriptionResponse = sub
      ? {
          id: sub.id,
          course_id: sub.courseId,
          course_name: sub.course.name,
          start_date: sub.startDate.toISOString(),
          end_date: sub.endDate.toISOString(),
          status: isSubActive ? "active" : "expired",
          frozen: sub.status === "FROZEN",
          frozen_until: sub.frozenUntil?.toISOString() ?? null,
          amount: sub.course.price,
        }
      : null;

    return NextResponse.json({
      subscription: subscriptionResponse,
      payments: paymentsResponse,
    });
  } catch (error: any) {
    console.error("Subscription API error:", error);
    return NextResponse.json({ error: "Abonement ma'lumotlarini yuklashda xatolik" }, { status: 500 });
  }
}
