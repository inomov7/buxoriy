import type { JWTPayload } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Xodim o'quvchini ko'ra oladimi: direktor va operator — hammani, ustoz — o'z guruhlaridagilarni. */
export async function canAccessStudent(session: JWTPayload, studentId: string) {
  if (session.role === "OWNER" || session.role === "CALL_CENTER") return true;
  if (session.role !== "TEACHER") return false;
  const link = await prisma.groupStudent.findFirst({
    where: { studentId, group: { teacher: { userId: session.userId } } },
    select: { id: true },
  });
  return Boolean(link);
}

/** Ustoz uchun faqat o'z guruhlari, boshqalar uchun hammasi. */
export async function staffGroupIds(session: JWTPayload): Promise<string[] | null> {
  if (session.role !== "TEACHER") return null;
  const groups = await prisma.group.findMany({ where: { teacher: { userId: session.userId } }, select: { id: true } });
  return groups.map((g) => g.id);
}
