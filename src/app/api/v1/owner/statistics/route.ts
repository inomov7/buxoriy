import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const [
      totalStudents,
      activeStudents,
      payments,
      leads,
      attendances,
      avgGradeRes,
      homeworkCount,
      homeworkSubmissionsCount,
    ] = await Promise.all([
      prisma.student.count(),
      prisma.student.count({
        where: {
          groupStudents: { some: { isActive: true } },
        },
      }),
      prisma.payment.findMany({
        where: { status: "SUCCESS" },
        select: { amount: true },
      }),
      prisma.lead.findMany({
        select: { id: true, source: true, status: true },
      }),
      prisma.attendance.findMany({
        select: { status: true },
      }),
      prisma.grade.aggregate({
        _avg: { grade: true },
      }),
      prisma.homework.count(),
      prisma.homeworkSubmission.count(),
    ]);

    const totalRevenue = payments.reduce((sum, p) => sum + p.amount, 0);
    const avgLtv = totalStudents > 0 ? Math.round(totalRevenue / totalStudents) : 0;
    const retentionRate = totalStudents > 0 ? ((activeStudents / totalStudents) * 100).toFixed(1) : "0";

    // Marketing breakdown
    const sourceMap: Record<string, { total: number; converted: number }> = {};
    leads.forEach((l) => {
      const src = l.source || "OTHER";
      if (!sourceMap[src]) {
        sourceMap[src] = { total: 0, converted: 0 };
      }
      sourceMap[src].total += 1;
      if (l.status === "PAID" || l.status === "REGISTERED") {
        sourceMap[src].converted += 1;
      }
    });

    const channelNames: Record<string, string> = {
      INSTAGRAM: "Instagram",
      FACEBOOK: "Facebook",
      TIKTOK: "TikTok",
      TELEGRAM: "Telegram",
      WEBSITE: "Veb-sayt",
      REFERRAL: "Tavsiya (Og'izdan-og'izga)",
      ADVERTISEMENT: "Tashqi Reklama / Banner",
      PHONE: "Telefon qo'ng'iroq",
      OTHER: "Boshqa manbalar",
    };

    const marketingBreakdown = Object.entries(sourceMap).map(([src, stat]) => {
      const conv = stat.total > 0 ? Math.round((stat.converted / stat.total) * 100) : 0;
      return {
        channel: channelNames[src] || src,
        leads: stat.total,
        conv: `${conv}%`,
        convertedCount: stat.converted,
      };
    });

    // Academic indicators
    const presentAttendances = attendances.filter((a) => a.status === "PRESENT").length;
    const avgAttendance = attendances.length > 0
      ? ((presentAttendances / attendances.length) * 100).toFixed(1)
      : "0";

    const avgScore = avgGradeRes._avg.grade
      ? (avgGradeRes._avg.grade <= 5 ? (avgGradeRes._avg.grade * 20).toFixed(1) : avgGradeRes._avg.grade.toFixed(1))
      : "0";

    const totalExpectedSubmissions = homeworkCount * Math.max(activeStudents, 1);
    const hwRate = totalExpectedSubmissions > 0
      ? Math.min(100, Math.round((homeworkSubmissionsCount / totalExpectedSubmissions) * 100))
      : (homeworkSubmissionsCount > 0 ? 100 : 0);

    return NextResponse.json({
      totalStudents,
      activeStudents,
      totalRevenue,
      avgLtv,
      retentionRate,
      totalLeads: leads.length,
      academic: {
        avgAttendance,
        avgScore,
        homeworkRate: `${hwRate}%`,
      },
      marketingBreakdown,
    });
  } catch (error) {
    console.error("Owner statistics API error:", error);
    return NextResponse.json(
      { error: "Statistika ma'lumotlarini yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
