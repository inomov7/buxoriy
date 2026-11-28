import { NextRequest, NextResponse } from "next/server";
import { quoteFor } from "@/lib/pricing";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { BillingError, recordPayment } from "@/lib/billing";
import { notifyUsers } from "@/lib/notify";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const payments = await prisma.payment.findMany({
      include: {
        student: { include: { user: true } },
        course: true,
        operator: { include: { user: true } },
        group: { select: { name: true } },
        teacher: { select: { user: { select: { firstName: true, lastName: true } } } },
        salesOperator: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = payments.map((p) => {
      let methodStr = "Naqd pul";
      if (p.provider === "CLICK") methodStr = "Click";
      else if (p.provider === "PAYME") methodStr = "Payme";
      else if (p.provider === "BANK_CARD") methodStr = "Bank kartasi";
      else if (p.provider === "OTHER") methodStr = "Uzum / Boshqa";

      return {
        id: p.id,
        receiptNumber: p.transactionId || `PAY-${p.id.slice(-6).toUpperCase()}`,
        studentName: `${p.student.user.firstName} ${p.student.user.lastName}`,
        studentPhone: p.student.user.phone || "",
        courseName: p.course.name,
        amount: p.amount,
        provider: p.provider,
        method: methodStr,
        status: p.status,
        date: (p.paidAt || p.createdAt).toLocaleDateString("ru-RU"),
        time: (p.paidAt || p.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
        cashier: p.operator ? `${p.operator.user.firstName} ${p.operator.user.lastName}` : "Tizim / Onlayn",
        // To‘lov paytidagi biriktiruv (keyin o‘quvchi guruhini almashtirsa ham o‘zgarmaydi)
        groupName: p.group?.name ?? null,
        teacherName: p.teacher ? `${p.teacher.user.firstName} ${p.teacher.user.lastName}`.trim() : null,
        salesOperatorName: p.salesOperator ? `${p.salesOperator.user.firstName} ${p.salesOperator.user.lastName}`.trim() : null,
      };
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Owner payments GET error:", error);
    return NextResponse.json({ error: "To'lovlarni yuklashda xatolik" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { session, error } = await authorize(["OWNER"]);
    if (error) return error;

    const body = await req.json().catch(() => ({}));
    if (typeof body.studentId !== "string" || typeof body.courseId !== "string") {
      return NextResponse.json({ error: "O'quvchi va kursni tanlang" }, { status: 400 });
    }

    // Tarif tanlansa — muddat tarifdan, summa (kiritilmagan bo‘lsa) tarif va chegirmalar bo‘yicha hisoblanadi
    const tariffId = typeof body.tariffId === "string" && body.tariffId ? body.tariffId : null;
    const quote = await quoteFor(body.studentId, body.courseId, { tariffId, months: Number(body.months) || 1 });
    if (tariffId && !quote) return NextResponse.json({ error: "Tarif topilmadi yoki o‘chirilgan" }, { status: 400 });
    const userNote = typeof body.note === "string" && body.note.trim() ? body.note.trim() : null;
    const priceNote = quote
      ? [quote.tariffName && `Tarif: ${quote.tariffName}`, quote.discountPercent && `chegirma ${quote.discountPercent}%`].filter(Boolean).join(", ")
      : "";
    const { payment, subscription, student, course } = await recordPayment({
      studentId: body.studentId,
      courseId: body.courseId,
      amount: body.amount !== undefined && body.amount !== "" && body.amount !== null ? body.amount : quote?.total,
      method: String(body.method || "CASH"),
      months: quote?.months ?? (Number(body.months) || 1),
      note: [userNote, priceNote].filter(Boolean).join(" · ") || null,
      groupId: typeof body.groupId === "string" && body.groupId ? body.groupId : null,
    });

    await audit(session.userId, "PAYMENT_CREATE", "Payment", payment.id, {
      newValue: {
        student: `${student.user.firstName} ${student.user.lastName}`,
        course: course.name,
        amount: payment.amount,
        provider: payment.provider,
        receipt: payment.transactionId,
        subscriptionUntil: subscription.endDate.toISOString(),
        groupId: payment.groupId,
        teacherId: payment.teacherId,
      },
    });

    void notifyUsers([student.user.id], {
      type: "PAYMENT",
      title: "To'lov qabul qilindi",
      body: `${course.name}: ${payment.amount.toLocaleString("ru-RU")} so'm. Abonement ${subscription.endDate.toLocaleDateString("ru-RU")} gacha.`,
      data: { screen: "payment" },
    }).catch((e) => console.error("Payment notify error:", e));

    return NextResponse.json(
      {
        success: true,
        paymentId: payment.id,
        receiptNumber: payment.transactionId,
        subscriptionUntil: subscription.endDate.toISOString(),
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof BillingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Owner payments POST error:", error);
    return NextResponse.json({ error: "To'lovni saqlashda xatolik yuz berdi" }, { status: 500 });
  }
}
