import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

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
      take: 50,
    });

    const formatted = logs.map((log) => ({
      id: log.id,
      userName: `${log.user.firstName} ${log.user.lastName}`,
      userRole: log.user.role,
      action: log.action,
      details: `${log.entity}: ${log.entityId}`,
      ipAddress: log.ip || "127.0.0.1",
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
