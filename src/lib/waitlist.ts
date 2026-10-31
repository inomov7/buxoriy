import { prisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";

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
  return waiting;
}
