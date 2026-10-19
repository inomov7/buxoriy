import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { sendPushToUsers } from "@/lib/push";

export interface NotifyPayload {
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * Bildirishnoma: ilovadagi ro'yxatga yozadi (persist) va qurilmalarga push yuboradi.
 * Push yuborilgan qurilmalar sonini qaytaradi.
 */
export async function notifyUsers(
  userIds: string[],
  payload: NotifyPayload,
  opts: { persist?: boolean } = {}
): Promise<number> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return 0;

  if (opts.persist !== false) {
    await prisma.notification.createMany({
      data: unique.map((userId) => ({
        userId,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        data: (payload.data ?? {}) as Prisma.InputJsonValue,
      })),
    });
  }

  try {
    return await sendPushToUsers(unique, {
      title: payload.title,
      body: payload.body,
      data: { type: payload.type, ...(payload.data ?? {}) },
    });
  } catch (e) {
    console.error("Push yuborishda xato:", e);
    return 0;
  }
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

/**
 * Yangi chat xabari — guruh a'zolari (o'quvchilar + ustoz)ga push.
 * Chat xabarlari bildirishnomalar ro'yxatini to'ldirib yubormasligi uchun bazaga yozilmaydi.
 */
export async function notifyChatMessage(message: {
  chatRoomId: string;
  senderId: string;
  content: string;
  type: string;
  sender: { firstName: string; lastName: string; role: string };
}) {
  const room = await prisma.chatRoom.findUnique({
    where: { id: message.chatRoomId },
    select: { groupId: true, group: { select: { name: true, teacher: { select: { userId: true } } } } },
  });
  if (!room) return;

  const recipients = [...(await groupStudentUserIds(room.groupId)), room.group.teacher.userId].filter(
    (id) => id !== message.senderId
  );
  const preview =
    message.type === "AUDIO" ? "🎤 Ovozli xabar" : message.type === "IMAGE" ? "📷 Rasm" : message.content;
  const who =
    message.sender.role === "OWNER"
      ? "Markaz ma'muriyati"
      : `${message.sender.firstName} ${message.sender.lastName}`;

  await notifyUsers(
    recipients,
    {
      type: "NEW_MESSAGE",
      title: `${room.group.name}`,
      body: `${who}: ${preview}`.slice(0, 200),
      data: { screen: "chat", groupId: room.groupId },
    },
    { persist: false }
  );
}
