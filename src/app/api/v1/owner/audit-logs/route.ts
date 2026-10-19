import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

const ACTION_LABELS: Record<string, string> = {
  LOGIN: "Tizimga kirish",
  PASSWORD_CHANGE: "Parol o'zgartirildi",
  PASSWORD_RESET: "Parol SMS orqali tiklandi",
  PAYMENT_CREATE: "To'lov qabul qilindi",
  STUDENT_CREATE: "O'quvchi qo'shildi",
  TEACHER_CREATE: "O'qituvchi qo'shildi",
  GROUP_CREATE: "Guruh yaratildi",
  COURSE_CREATE: "Kurs yaratildi",
  GROUP_STUDENT_ADD: "Guruhga o'quvchi qo'shildi",
  GROUP_STUDENT_REMOVE: "Guruhdan o'quvchi chiqarildi",
  LEAD_CONVERT: "Lead o'quvchiga aylantirildi",
  ANNOUNCEMENT_SEND: "E'lon yuborildi",
  SMS_SEND: "SMS yuborildi",
  SETTINGS_UPDATE: "Sozlamalar o'zgartirildi",
  PROFILE_UPDATE: "Profil yangilandi",
  ACCOUNT_DELETE: "Hisob o'chirildi",
};

function describe(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  return Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(" · ")
    .slice(0, 300);
}

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const logs = await prisma.auditLog.findMany({
      include: {
        user: true,
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    });

    const formatted = logs.map((log) => ({
      id: log.id,
      userName: `${log.user.firstName} ${log.user.lastName}`,
      userRole: log.user.role,
      action: ACTION_LABELS[log.action] ?? log.action,
      details: describe(log.newValue) || `${log.entity} · ${log.entityId.slice(-8)}`,
      ipAddress: log.ip || "—",
      timestamp: new Date(log.createdAt).toLocaleString("uz-UZ"),
    }));

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("Audit logs error:", error);
    return NextResponse.json(
      { error: "Audit jurnallarini yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
