import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const subscriptions = await prisma.subscription.findMany({
      include: {
        student: {
          include: {
            user: true,
            groupStudents: {
              where: { isActive: true },
              include: { group: true },
            },
          },
        },
        course: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const now = new Date();

    const formatted = subscriptions.map((s) => {
      const daysLeft = Math.max(0, Math.ceil((s.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
      const groupName = s.student.groupStudents[0]?.group.name || "—";

      return {
        id: s.id,
        studentName: `${s.student.user.firstName} ${s.student.user.lastName}`,
        phone: s.student.user.phone,
        groupName,
        courseName: s.course.name,
        startDate: s.startDate.toLocaleDateString("ru-RU"),
        endDate: s.endDate.toLocaleDateString("ru-RU"),
        price: s.course.price,
        daysLeft,
        status: s.status === "ACTIVE" && s.endDate.getTime() < now.getTime() ? "EXPIRED" : s.status,
        frozenUntil: s.frozenUntil?.toLocaleDateString("ru-RU") ?? null,
        freezeReason: s.freezeReason,
      };
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Owner subscriptions GET error:", error);
    return NextResponse.json({ error: "Abonementlarni yuklashda xatolik" }, { status: 500 });
  }
}
