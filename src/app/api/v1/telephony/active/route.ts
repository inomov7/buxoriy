import { NextResponse } from "next/server";
import { prisma, systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { getCenterSettings } from "@/lib/center";

/**
 * Kiruvchi qo‘ng‘iroq oynasi uchun (CRM har 3 soniyada so‘raydi): hozir jiringlayotgan / gaplashilayotgan
 * kiruvchi qo‘ng‘iroqlar va raqam egasi (lead yoki o‘quvchi). `canCall` — "qo‘ng‘iroq qilish" tugmasi ishlaydimi.
 */
export async function GET() {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ enabled: false, canCall: false, calls: [] });
  const settings = await getCenterSettings(centerId);
  const enabled = Boolean(settings.pbxDomain && settings.pbxApiKey);
  if (!enabled) return NextResponse.json({ enabled: false, canCall: false, calls: [] });

  const me = await systemPrisma.user.findUnique({ where: { id: session.userId }, select: { pbxExtension: true } });
  const calls = await prisma.phoneCall.findMany({
    where: {
      direction: "INBOUND",
      status: { in: ["RINGING", "ANSWERED"] },
      endedAt: null,
      // Webhook "tugadi" hodisasi kelmay qolsa ham oyna osilib qolmasin
      startedAt: { gte: new Date(Date.now() - 3 * 60_000) },
      // Operator — o‘ziga yo‘naltirilgan yoki hali hech kimga ulanmagan qo‘ng‘iroqlar; super admin — hammasi
      ...(session.role === "OWNER" ? {} : { OR: [{ userId: session.userId }, { userId: null }] }),
    },
    orderBy: { startedAt: "desc" },
    take: 3,
    include: { lead: { select: { id: true, name: true, status: true, note: true, course: { select: { name: true } } } } },
  });

  const studentIds = calls.map((c) => c.studentId).filter((x): x is string => !!x);
  const students = studentIds.length
    ? await prisma.student.findMany({
        where: { id: { in: studentIds } },
        select: { id: true, user: { select: { firstName: true, lastName: true, phone: true } } },
      })
    : [];
  const byId = new Map(students.map((s) => [s.id, s]));

  return NextResponse.json({
    enabled,
    canCall: Boolean(me?.pbxExtension),
    calls: calls.map((c) => {
      const st = c.studentId ? byId.get(c.studentId) : null;
      return {
        id: c.id,
        phone: c.clientPhone,
        status: c.status,
        startedAt: c.startedAt,
        mine: c.userId === session.userId,
        lead: c.lead ? { id: c.lead.id, name: c.lead.name, status: c.lead.status, course: c.lead.course?.name ?? null, note: c.lead.note } : null,
        student: st
          ? { id: st.id, name: `${st.user.firstName} ${st.user.lastName}`.trim(), isParent: st.user.phone !== c.clientPhone }
          : null,
      };
    }),
  });
}
