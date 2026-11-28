import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export interface NotifyPayload {
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * Bildirishnoma: CRM ichidagi bildirishnomalar ro'yxatiga yozadi.
 * Yozilgan qabul qiluvchilar sonini qaytaradi.
 */
export async function notifyUsers(
  userIds: string[],
  payload: NotifyPayload
): Promise<number> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return 0;

  await prisma.notification.createMany({
    data: unique.map((userId) => ({
      userId,
      type: payload.type,
      title: payload.title,
      body: payload.body,
      data: (payload.data ?? {}) as Prisma.InputJsonValue,
    })),
  });
  return unique.length;
}

/** Guruhdagi faol o'quvchilarning user ID lari. */
export async function groupStudentUserIds(groupId: string): Promise<string[]> {
  const rows = await prisma.groupStudent.findMany({
    where: { groupId, isActive: true },
    select: { student: { select: { userId: true } } },
  });
  return rows.map((r) => r.student.userId);
}

export async function notifyGroupStudents(groupId: string, payload: NotifyPayload) {
  return notifyUsers(await groupStudentUserIds(groupId), payload);
}
