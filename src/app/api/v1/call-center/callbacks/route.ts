import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const callbacks = await prisma.callback.findMany({
      include: {
        lead: {
          include: {
            course: true,
          },
        },
        operator: {
          include: {
            user: true,
          },
        },
      },
      orderBy: { scheduledAt: "asc" },
    });

    const formatted = callbacks.map((cb) => ({
      id: cb.id,
      leadName: cb.lead.name,
      phone: cb.lead.phone,
      course: cb.lead.course?.name || "Biriktirilmagan",
      scheduledTime: new Date(cb.scheduledAt).toLocaleString("uz-UZ", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
      priority: "HIGH" as const,
      notes: cb.note || "",
      status: cb.isCompleted ? ("COMPLETED" as const) : ("PENDING" as const),
    }));

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("Get callbacks error:", error);
    return NextResponse.json(
      { error: "Qayta qo'ng'iroqlarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const { leadId, scheduledAt, note, operatorId } = body ?? {};

    if (typeof leadId !== "string" || !leadId) {
      return NextResponse.json({ error: "Lead tanlanmagan" }, { status: 400 });
    }
    // prisma markaz bo‘yicha cheklangan — boshqa markaz lidi/operatori topilmaydi
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { id: true, operatorId: true } });
    if (!lead) return NextResponse.json({ error: "Lead topilmadi" }, { status: 404 });
    const when = scheduledAt ? new Date(scheduledAt) : new Date();
    if (Number.isNaN(when.getTime())) {
      return NextResponse.json({ error: "Sana noto‘g‘ri" }, { status: 400 });
    }

    // Operator: so‘rovda berilgan → lid operatori → belgilayotgan operatorning o‘zi → markazdagi birinchi operator
    let finalOperatorId: string | undefined;
    if (operatorId) {
      const op = await prisma.callCenterOperator.findUnique({ where: { id: String(operatorId) }, select: { id: true } });
      if (!op) return NextResponse.json({ error: "Operator topilmadi" }, { status: 400 });
      finalOperatorId = op.id;
    } else if (lead.operatorId) {
      finalOperatorId = lead.operatorId;
    } else {
      const me = await prisma.callCenterOperator.findUnique({ where: { userId: session.userId }, select: { id: true } });
      finalOperatorId = (me ?? (await prisma.callCenterOperator.findFirst({ select: { id: true } })))?.id;
    }

    if (!finalOperatorId) {
      return NextResponse.json(
        { error: "Operator topilmadi" },
        { status: 400 }
      );
    }

    const callback = await prisma.callback.create({
      data: {
        leadId,
        operatorId: finalOperatorId,
        scheduledAt: when,
        note: note || "",
        isCompleted: false,
      },
      include: {
        lead: { include: { course: true } },
      },
    });

    return NextResponse.json(callback, { status: 201 });
  } catch (error) {
    console.error("Create callback error:", error);
    return NextResponse.json(
      { error: "Qayta qo'ng'iroq saqlashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    const { id, isCompleted } = body ?? {};
    if (typeof id !== "string" || !id) {
      return NextResponse.json({ error: "Qayta aloqa tanlanmagan" }, { status: 400 });
    }
    const existing = await prisma.callback.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Qayta aloqa topilmadi" }, { status: 404 });

    const finalIsCompleted = isCompleted ?? true;
    const updated = await prisma.callback.update({
      where: { id },
      data: {
        isCompleted: finalIsCompleted,
        completedAt: finalIsCompleted ? new Date() : null,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Update callback error:", error);
    return NextResponse.json(
      { error: "Qayta qo'ng'iroqni yangilashda xatolik" },
      { status: 500 }
    );
  }
}
