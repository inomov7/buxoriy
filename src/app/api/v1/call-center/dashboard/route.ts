import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const [
      newLeadsCount,
      callbacksCount,
      noAnswerCount,
      trialLessonCount,
      inProgressCount,
      totalLeadsCount,
      recentLeadsRaw,
      callbacksRaw,
    ] = await Promise.all([
      prisma.lead.count({ where: { status: "NEW" } }),
      prisma.callback.count({ where: { isCompleted: false } }),
      prisma.lead.count({ where: { status: "NO_ANSWER" } }),
      prisma.lead.count({ where: { status: "TRIAL_LESSON" } }),
      prisma.lead.count({ where: { status: "IN_PROGRESS" } }),
      prisma.lead.count(),
      prisma.lead.findMany({
        include: { course: true },
        orderBy: { createdAt: "desc" },
        take: 6,
      }),
      prisma.callback.findMany({
        where: { isCompleted: false },
        include: {
          lead: { include: { course: true } },
        },
        orderBy: { scheduledAt: "asc" },
        take: 5,
      }),
    ]);

    const statusMap: Record<string, { label: string; color: string }> = {
      NEW: { label: "Yangi lead", color: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" },
      FIRST_CALL: { label: "Birinchi qo'ng'iroq", color: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400" },
      IN_PROGRESS: { label: "Jarayonda", color: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" },
      NO_ANSWER: { label: "Ko'tarmadi", color: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400" },
      TRIAL_LESSON: { label: "Sinov darsi", color: "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400" },
      PAID: { label: "To'langan", color: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" },
      REJECTED: { label: "Rad etildi", color: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400" },
      UNREVIEWED: { label: "Ko'rib chiqilmagan", color: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300" },
    };

    const recentLeads = recentLeadsRaw.map((l) => ({
      name: l.name,
      source: l.source,
      course: l.course?.name || "Biriktirilmagan",
      status: statusMap[l.status]?.label || l.status,
      statusColor: statusMap[l.status]?.color || "bg-gray-100 text-gray-700",
    }));

    const todayCallbacks = callbacksRaw.map((cb) => ({
      name: cb.lead.name,
      phone: cb.lead.phone,
      time: new Date(cb.scheduledAt).toLocaleTimeString("uz-UZ", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      course: cb.lead.course?.name || "Kurs tanlanmagan",
      note: cb.note || "Qayta aloqa",
    }));

    return NextResponse.json({
      newLeadsCount,
      callbacksCount,
      noAnswerCount,
      trialLessonCount,
      inProgressCount,
      totalLeadsCount,
      recentLeads,
      todayCallbacks,
    });
  } catch (error) {
    console.error("Call center dashboard stats error:", error);
    return NextResponse.json(
      { error: "Call center ma'lumotlarini yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
