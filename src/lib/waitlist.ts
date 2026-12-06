import { prisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { getCenterSettings } from "@/lib/center";
import { isSmsConfigured, sendSms } from "@/lib/sms";

/** Guruhda joy bo‘shaganda: shu guruh yoki kurs navbatidagilar bo‘lsa — operator va super adminlarga xabar. */
export async function seatFreed(groupId: string) {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: { name: true, courseId: true, maxStudents: true, _count: { select: { students: { where: { isActive: true } } } } },
  });
  if (!group || group._count.students >= group.maxStudents) return 0;
  const waiting = await prisma.waitlistEntry.count({
    where: { status: "WAITING", OR: [{ groupId }, { groupId: null, courseId: group.courseId }] },
  });
  if (!waiting) return 0;
  const staff = await prisma.user.findMany({ where: { isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } }, select: { id: true } });
  await notifyUsers(staff.map((s) => s.id), {
    type: "NEW_LEAD",
    title: "Guruhda joy bo‘shadi",
    body: `${group.name}: ${group.maxStudents - group._count.students} ta bo‘sh joy, navbatda ${waiting} kishi`,
    data: { groupId },
  }).catch(() => 0);
  await offerSeats(groupId, group.name, group.maxStudents - group._count.students).catch(() => 0);
  return waiting;
}

/** Sozlamada yoqilgan bo‘lsa — navbatdagi birinchi N kishiga (N = bo‘sh joy) SMS taklif. */
async function offerSeats(groupId: string, groupName: string, free: number) {
  if (free <= 0 || !isSmsConfigured()) return 0;
  const group = await prisma.group.findUnique({ where: { id: groupId }, select: { courseId: true, course: { select: { name: true, centerId: true } } } });
  if (!group) return 0;
  // Sozlama guruhning o‘z markazidan (so‘rovdan tashqarida chaqirilsa ham to‘g‘ri markaz)
  const s = await getCenterSettings(group.course.centerId);
  if (!s.waitlistAutoOffer || !s.waitlistOfferText) return 0;
  const entries = await prisma.waitlistEntry.findMany({
    where: { status: "WAITING", notifiedAt: null, OR: [{ groupId }, { groupId: null, courseId: group.courseId }] },
    orderBy: { createdAt: "asc" },
    take: free,
  });
  for (const e of entries) {
    const text = s.waitlistOfferText.replaceAll("{ism}", e.name.split(" ")[0] || "").replaceAll("{guruh}", groupName).replaceAll("{kurs}", group.course.name).replaceAll("{markaz}", s.centerName).slice(0, 480);
    const r = await sendSms(e.phone, text, { purpose: "waitlist_offer", centerId: s.centerId });
    if (r.status === "SENT") await prisma.waitlistEntry.update({ where: { id: e.id }, data: { status: "NOTIFIED", notifiedAt: new Date() } });
  }
  return entries.length;
}
