import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }

    const currentOperator = session.role === "CALL_CENTER"
      ? await prisma.callCenterOperator.findUnique({
          where: { userId: session.userId },
          include: { user: true },
        })
      : null;

    const leads = await prisma.lead.findMany({
      include: {
        course: true,
        operator: { include: { user: true } },
        callbacks: { orderBy: { createdAt: "desc" }, take: 1 },
        adInfo: { select: { platform: true, campaignName: true, adName: true, formName: true, channel: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = leads.map((l) => ({
      id: l.id,
      fullName: l.name,
      phone: l.phone,
      course: l.course?.name || "Tanlanmagan",
      source: l.source,
      status: l.status,
      stageId: l.stageId,
      quality: l.quality,
      campaign: l.adInfo ? l.adInfo.campaignName || l.adInfo.formName || l.adInfo.adName || null : null,
      adChannel: l.adInfo?.channel ?? null,
      operatorId: l.operatorId,
      operator: l.operator?.user ? `${l.operator.user.firstName} ${l.operator.user.lastName}`.trim() : "Belgilanmagan",
      isMine: currentOperator ? l.operatorId === currentOperator.id : false,
      isClaimed: !!l.operatorId,
      callCount: l.callbacks.length,
      lastCallNote: l.callbacks[0]?.note || l.note || undefined,
      rejectionReason: l.rejectionReason || undefined,
      callbackReason: l.callbackReason || undefined,
      nextContactDate: l.nextContactDate
        ? l.nextContactDate.toISOString()
        : l.callbacks[0]?.scheduledAt
        ? l.callbacks[0].scheduledAt.toISOString()
        : undefined,
      createdAt: l.createdAt.toLocaleDateString("ru-RU"),
    }));

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Call center leads GET error:", error);
    return NextResponse.json({ error: "Leadlarni yuklashda xatolik: " + (error?.message || error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { phone, courseId, source, note } = body;
    const fullName = body.fullName || body.name;

    if (!fullName || !phone) {
      return NextResponse.json({ error: "Ism va telefon raqam ko'rsatilishi shart" }, { status: 400 });
    }

    const lead = await prisma.lead.create({
      data: {
        name: fullName,
        phone,
        courseId: courseId || null,
        source: source || "OTHER",
        status: "NEW",
        note: note || null,
      },
    });

    return NextResponse.json({ success: true, leadId: lead.id }, { status: 201 });
  } catch (error: any) {
    console.error("Call center leads POST error:", error);
    return NextResponse.json({ error: "Leadni yaratishda xatolik yuz berdi" }, { status: 500 });
  }
}
