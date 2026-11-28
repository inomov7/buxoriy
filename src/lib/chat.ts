import { prisma } from "@/lib/db";
import { attachmentKind } from "@/lib/uploads";
import { publishChatEvent } from "@/lib/chat-events";

export class ChatInputError extends Error {}

export const staffMessageInclude = {
  sender: { select: { id: true, firstName: true, lastName: true, role: true, avatar: true } },
  attachments: true,
  // Javob berilgan xabarning qisqa ko'rinishi (Telegram'dagidek)
  replyTo: {
    select: { id: true, content: true, type: true, isDeleted: true, sender: { select: { firstName: true, lastName: true } } },
  },
} as const;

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
  replyToId?: unknown;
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

  // Javob faqat shu xonadagi mavjud xabarga
  let replyToId: string | null = null;
  if (typeof input.replyToId === "string" && input.replyToId) {
    const target = await prisma.message.findFirst({
      where: { id: input.replyToId, chatRoomId: input.chatRoomId, isDeleted: false },
      select: { id: true },
    });
    if (!target) throw new ChatInputError("Javob berilayotgan xabar topilmadi");
    replyToId = target.id;
  }

  const fallback =
    kind === "audio" ? `🎤 Ovozli xabar (${duration ?? 0}s)` : kind === "image" ? "📷 Rasm" : "";

  const message = await prisma.message.create({
    data: {
      chatRoomId: input.chatRoomId,
      senderId: input.senderId,
      content: content || fallback,
      type: kind === "audio" ? "AUDIO" : kind === "image" ? "IMAGE" : "TEXT",
      replyToId,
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
    include: staffMessageInclude,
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
    replyTo: m.replyTo
      ? {
          id: m.replyTo.id,
          senderName: `${m.replyTo.sender.firstName} ${m.replyTo.sender.lastName}`,
          content: m.replyTo.isDeleted ? "Xabar o'chirilgan" : m.replyTo.content.slice(0, 200),
        }
      : null,
    time: new Date(m.createdAt).toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" }),
    createdAt: m.createdAt.toISOString(),
  };
}

/** Hodisadagi xabarni bazadan oladi (SSE uchun). */
export function loadMessage(id: string) {
  return prisma.message.findUnique({ where: { id }, include: staffMessageInclude });
}
