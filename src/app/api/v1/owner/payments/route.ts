import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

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
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json();
    const { studentName, courseName, amount, method } = body;

    if (!studentName || !amount) {
      return NextResponse.json({ error: "O'quvchi va to'lov summasi kiritilishi shart" }, { status: 400 });
    }

    const students = await prisma.student.findMany({
      include: { user: true },
    });
    const matchedStudent = students.find(
      (s) => `${s.user.firstName} ${s.user.lastName}`.toLowerCase().includes(studentName.toLowerCase())
    ) || students[0];

    if (!matchedStudent) {
      return NextResponse.json({ error: "Tizimda o'quvchi topilmadi" }, { status: 404 });
    }

    const courses = await prisma.course.findMany();
    const matchedCourse = courses.find((c) => c.name.toLowerCase().includes((courseName || "").toLowerCase())) || courses[0];

    if (!matchedCourse) {
      return NextResponse.json({ error: "Tizimda kurs topilmadi" }, { status: 404 });
    }

    let provider: "CASH" | "CLICK" | "PAYME" | "BANK_CARD" | "OTHER" = "CASH";
    if (method === "CLICK") provider = "CLICK";
    else if (method === "PAYME") provider = "PAYME";
    else if (method === "BANK_TRANSFER") provider = "BANK_CARD";
    else if (method === "UZUM") provider = "OTHER";

    const payment = await prisma.payment.create({
      data: {
        studentId: matchedStudent.id,
        courseId: matchedCourse.id,
        amount: Number(amount),
        provider,
        status: "SUCCESS",
        paidAt: new Date(),
        transactionId: `PAY-${Date.now().toString().slice(-6)}`,
      },
    });

    return NextResponse.json({ success: true, paymentId: payment.id }, { status: 201 });
  } catch (error: any) {
    console.error("Owner payment POST error:", error);
    return NextResponse.json({ error: "To'lovni saqlashda xatolik: " + error.message }, { status: 500 });
  }
}

