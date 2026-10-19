import { prisma } from "@/lib/db";
import { attachmentKind } from "@/lib/uploads";
import { publishChatEvent } from "@/lib/chat-events";

export class ChatInputError extends Error {}

/**
 * Chat xabarini yaratadi. Biriktirma faqat o'zimizning upload endpoint bergan
 * URL bo'lishi mumkin (tashqi havola / javascript: rad etiladi).
 */
export async function createChatMessage(input: {
  chatRoomId: string;
  senderId: string;
  content?: string;
  attachmentUrl?: unknown;
  audioDuration?: unknown;
}) {
  const content = typeof input.content === "string" ? input.content.trim() : "";
  const url = input.attachmentUrl || null;
  const kind = url ? attachmentKind(url) : null;
  if (url && !kind) throw new ChatInputError("Biriktirilgan fayl havolasi noto'g'ri");
  if (!content && !kind) throw new ChatInputError("Xabar matni yoki fayli bo'sh bo'lishi mumkin emas");
  if (content.length > 4000) throw new ChatInputError("Xabar juda uzun");

  const duration =
    typeof input.audioDuration === "number" && input.audioDuration > 0
      ? Math.min(Math.round(input.audioDuration), 3600)
      : null;

  const fallback =
    kind === "audio" ? `🎤 Ovozli xabar (${duration ?? 0}s)` : kind === "image" ? "📷 Rasm" : "";

  const message = await prisma.message.create({
    data: {
      chatRoomId: input.chatRoomId,
      senderId: input.senderId,
      content: content || fallback,
      type: kind === "audio" ? "AUDIO" : kind === "image" ? "IMAGE" : "TEXT",
      ...(kind
        ? {
            attachments: {
              create: [
                {
                  url: url as string,
                  name: kind === "audio" ? "voice" : "image",
                  type: kind === "audio" ? "audio" : "image",
                  // Audio uchun davomiylik (soniya) saqlanadi
                  size: kind === "audio" ? duration ?? 0 : 0,
                },
              ],
            },
          }
        : {}),
    },
    include: {
      sender: { select: { id: true, firstName: true, lastName: true, role: true, avatar: true } },
      attachments: true,
    },
  });

  // Real vaqt: shu xonani tinglayotgan barcha ochiq chatlarga
  publishChatEvent({ type: "message", chatRoomId: message.chatRoomId, messageId: message.id });
  return message;
}

type StaffMessage = Awaited<ReturnType<typeof createChatMessage>>;

/** CRM (ustoz/admin) chat sahifalari uchun yagona format. */
export function serializeStaffMessage(m: StaffMessage) {
  const isAdmin = m.sender.role === "OWNER";
  const isTeacher = m.sender.role === "TEACHER";
  const attachment = m.attachments[0];
  return {
    id: m.id,
    chatRoomId: m.chatRoomId,
    senderId: m.senderId,
    senderName: isAdmin
      ? "👑 Markaz Ma'muriyati (Admin)"
      : `${m.sender.firstName} ${m.sender.lastName}${isTeacher ? " (Ustoz)" : ""}`,
    senderRole: m.sender.role,
    isAdmin,
    isTeacher,
    content: m.content,
    type: m.type,
    attachmentUrl: attachment?.url ?? null,
    audioDuration: m.type === "AUDIO" ? attachment?.size ?? null : null,
    time: new Date(m.createdAt).toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" }),
    createdAt: m.createdAt.toISOString(),
  };
}

export const staffMessageInclude = {
  sender: { select: { id: true, firstName: true, lastName: true, role: true, avatar: true } },
  attachments: true,
} as const;

/** Mobil ilova formati (ChatMessage.fromJson bilan mos). */
export function serializeMobileMessage(m: StaffMessage, viewerUserId: string, groupId: string) {
  const isAdmin = m.sender.role === "OWNER";
  const isTeacher = m.sender.role === "TEACHER";
  const attachment = m.attachments[0];
  const type = m.type === "AUDIO" ? "audio" : m.type === "IMAGE" ? "image" : "text";
  return {
    id: m.id,
    group_id: groupId,
    sender_id: m.senderId,
    sender_name: isAdmin
      ? "👑 Markaz Ma'muriyati (Admin)"
      : `${m.sender.firstName} ${m.sender.lastName}${isTeacher ? " (Ustoz)" : ""}`,
    sender_avatar: m.sender.avatar,
    content: m.content,
    type,
    attachment_url: attachment?.url ?? null,
    attachment_name: attachment?.name ?? null,
    audio_duration: type === "audio" ? attachment?.size ?? null : null,
    timestamp: m.createdAt.toISOString(),
    is_read: true,
    is_admin: isAdmin,
    is_teacher: isTeacher,
    is_me: m.senderId === viewerUserId,
    reply_to_id: m.replyToId,
  };
}

/** Hodisadagi xabarni bazadan oladi (SSE uchun). */
export function loadMessage(id: string) {
  return prisma.message.findUnique({ where: { id }, include: staffMessageInclude });
}
