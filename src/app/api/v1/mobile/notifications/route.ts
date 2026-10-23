import { NextRequest, NextResponse } from "next/server";
import { getMobileAccount } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    // O‘quvchi ham, ota-ona ham — bildirishnomalar foydalanuvchi bo‘yicha
    const account = await getMobileAccount(req);
    if (!account) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const notifications = await prisma.notification.findMany({
      where: { userId: account.userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const result = notifications.map((n) => {
      let typeStr = "announcement";
      if (n.type === "NEW_LEAD") typeStr = "announcement";
      else if (n.type === "NEW_MESSAGE") typeStr = "newChatMessage";
      else if (n.type === "VIDEO_LESSON") typeStr = "lessonStarting";
      else if (n.type === "NEW_STUDENT") typeStr = "announcement";
      else if (n.type === "PAYMENT") typeStr = "paymentSuccess";
      else if (n.type === "SUBSCRIPTION") typeStr = "subscriptionExpiring";
      else if (n.type === "HOMEWORK") typeStr = "newLesson";
      else if (n.type === "ATTENDANCE") typeStr = "newLesson";
      else if (n.type === "GRADE") typeStr = "newGrade";
      else if (n.type === "ADMIN_MESSAGE") typeStr = "announcement";

      return {
        id: n.id,
        type: typeStr,
        title: n.title,
        body: n.body,
        isRead: n.isRead,
        timestamp: n.createdAt.toISOString(),
        data: n.data,
      };
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Mobile notifications GET error:", error);
    return NextResponse.json({ error: "Bildirishnomalarni yuklashda xatolik" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    // O‘quvchi ham, ota-ona ham — bildirishnomalar foydalanuvchi bo‘yicha
    const account = await getMobileAccount(req);
    if (!account) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    // Mark all as read
    await prisma.notification.updateMany({
      where: { userId: account.userId, isRead: false },
      data: { isRead: true },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Mobile notifications PUT error:", error);
    return NextResponse.json({ error: "Xatolik" }, { status: 500 });
  }
}
