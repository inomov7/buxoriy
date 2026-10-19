import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const notifications = await prisma.notification.findMany({
      where: { userId: session.userId },
      orderBy: { createdAt: "desc" },
    });

    const result = notifications.map((n) => {
      let type: "CLASS" | "HOMEWORK" | "SYSTEM" = "SYSTEM";
      if (n.type === "VIDEO_LESSON" || n.type === "ATTENDANCE") type = "CLASS";
      if (n.type === "HOMEWORK") type = "HOMEWORK";

      return {
        id: n.id,
        title: n.title,
        body: n.body,
        time: n.createdAt.toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" }),
        read: n.isRead,
        type,
      };
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Notifications GET error:", error);
    return NextResponse.json({ error: "Bildirishnomalarni yuklashda xatolik" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    await prisma.notification.updateMany({
      where: { userId: session.userId, isRead: false },
      data: { isRead: true },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Notifications PATCH error:", error);
    return NextResponse.json({ error: "Bildirishnomalarni yangilashda xatolik" }, { status: 500 });
  }
}
