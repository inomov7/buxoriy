import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { listDebtors } from "@/lib/debts";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const [
      totalStudents,
      activeStudents,
      totalTeachers,
      activeGroups,
      totalLeads,
      totalCourses,
      payments,
      recentStudentsRaw,
      leads,
    ] = await Promise.all([
      prisma.student.count(),
      prisma.student.count({
        where: {
          groupStudents: { some: { isActive: true } },
        },
      }),
      prisma.teacher.count(),
      prisma.group.count({ where: { status: "ACTIVE" } }),
      prisma.lead.count(),
      prisma.course.count({ where: { isActive: true } }),
      prisma.payment.findMany({
        where: { status: "SUCCESS" },
        include: {
          student: { include: { user: true } },
          course: true,
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.student.findMany({
        include: {
          user: true,
          groupStudents: {
            where: { isActive: true },
            include: { group: { include: { course: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.lead.findMany({
        select: { source: true },
      }),
    ]);

    const allSuccessfulPayments = await prisma.payment.findMany({
      // Moliya bo‘limi bilan bir xil: to‘liq va qisman to‘lovlar
      where: { status: { in: ["SUCCESS", "PARTIAL"] } },
      include: { course: true },
      orderBy: { createdAt: "asc" },
    });

    const totalRevenue = allSuccessfulPayments.reduce((sum, p) => sum + p.amount, 0);
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const monthRevenue = allSuccessfulPayments.filter((p) => p.createdAt >= monthStart).reduce((sum, p) => sum + p.amount, 0);
    // Cheklangan rol (masalan, menejer) markaz pullarini ko‘rmaydi
    const [canFinance, canPayments] = await Promise.all([hasPermission(session.userId, "finance.view"), hasPermission(session.userId, "payments.view")]);
    const debtors = canPayments ? await listDebtors() : [];
    const expiringSoon = canPayments
      ? await prisma.subscription.count({ where: { status: "ACTIVE", endDate: { gte: new Date(), lt: new Date(Date.now() + 3 * 86_400_000) } } })
      : 0;

    // Calculate dynamic monthly revenue data for last 6 months
    const monthNamesUz = ["Yan", "Fev", "Mar", "Apr", "May", "Iyn", "Iyl", "Avg", "Sen", "Okt", "Noy", "Dek"];
    const monthlyMap = new Map<string, number>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = monthNamesUz[d.getMonth()];
      monthlyMap.set(key, 0);
    }

    allSuccessfulPayments.forEach((p) => {
      const pDate = new Date(p.createdAt);
      const mKey = monthNamesUz[pDate.getMonth()];
      if (monthlyMap.has(mKey)) {
        monthlyMap.set(mKey, (monthlyMap.get(mKey) || 0) + p.amount);
      }
    });

    const monthlyRevenueData = Array.from(monthlyMap.entries()).map(([name, value]) => ({
      name,
      value,
    }));

    // Calculate real course revenue data
    const courseMap: Record<string, number> = {};
    allSuccessfulPayments.forEach((p) => {
      const cName = p.course?.name || "Boshqa";
      courseMap[cName] = (courseMap[cName] || 0) + p.amount;
    });

    const courseRevenueData = Object.entries(courseMap).map(([name, value]) => ({
      name,
      value,
    }));

    // Calculate lead sources distribution
    const sourceCounts: Record<string, number> = {};
    leads.forEach((l) => {
      sourceCounts[l.source] = (sourceCounts[l.source] || 0) + 1;
    });

    const sourceLabels: Record<string, { label: string; color: string }> = {
      INSTAGRAM: { label: "Instagram", color: "#E1306C" },
      FACEBOOK: { label: "Facebook", color: "#1877F2" },
      TIKTOK: { label: "TikTok", color: "#111827" },
      TELEGRAM: { label: "Telegram", color: "#0088cc" },
      REFERRAL: { label: "Tavsiya", color: "#10b981" },
      WEBSITE: { label: "Sayt", color: "#6366f1" },
      ADVERTISEMENT: { label: "Reklama", color: "#f59e0b" },
      PHONE: { label: "Telefon", color: "#ec4899" },
      OTHER: { label: "Boshqa", color: "#8b5cf6" },
    };

    const leadSourceData = Object.entries(sourceCounts).map(([key, count]) => ({
      name: sourceLabels[key]?.label || key,
      value: count,
      color: sourceLabels[key]?.color || "#6b7280",
    }));

    const recentStudents = recentStudentsRaw.map((s) => ({
      name: `${s.user.firstName} ${s.user.lastName}`,
      course: s.groupStudents[0]?.group.course.name || "Biriktirilmagan",
      date: new Date(s.createdAt).toLocaleDateString("uz-UZ"),
      status: "Faol",
    }));

    const recentPayments = payments.map((p) => ({
      student: `${p.student.user.firstName} ${p.student.user.lastName}`,
      amount: p.amount.toLocaleString("uz-UZ"),
      course: p.course.name,
      status: "Muvaffaqiyatli",
    }));

    return NextResponse.json({
      totalStudents,
      activeStudents,
      totalTeachers,
      activeGroups,
      totalLeads,
      totalCourses,
      showMoney: canFinance,
      totalRevenue: canFinance ? totalRevenue : null,
      monthlyRevenue: canFinance ? monthRevenue : null,
      debtAmount: canPayments ? debtors.reduce((s, d) => s + d.amount, 0) : null,
      debtorsCount: canPayments ? debtors.length : null,
      expiringSoon,
      monthlyRevenueData: canFinance ? monthlyRevenueData : [],
      courseRevenueData: canFinance ? courseRevenueData : [],
      leadSourceData,
      recentStudents,
      recentPayments: canPayments ? recentPayments : [],
    });
  } catch (error) {
    console.error("Owner dashboard stats error:", error);
    return NextResponse.json(
      { error: "Dashboard ma'lumotlarini yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
