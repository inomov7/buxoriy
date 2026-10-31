import { randomInt } from "crypto";
import { prisma } from "@/lib/db";

/** Kod amal qilish muddati — dars boshida ekranga chiqariladi, kechikkanlar ham kiritadi. */
export const CHECKIN_TTL_MIN = 20;
/** Jadvaldagi boshlanishdan shuncha daqiqa keyin kelgan — "kechikdi". */
export const LATE_AFTER_MIN = 10;

/** Guruhning bugungi darsi (yo‘q bo‘lsa yaratiladi — ustoz davomati bilan bir xil qoida). */
export async function todayLesson(group: { id: string; teacherId: string }, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const lesson = await prisma.lesson.findFirst({ where: { groupId: group.id, date: { gte: start, lte: end } } });
  return lesson ?? prisma.lesson.create({ data: { groupId: group.id, teacherId: group.teacherId, date: now, topic: "Dars" } });
}

/** Markazda hozir amal qilayotgan kodlar bilan to‘qnashmaydigan 6 xonali kod. */
export async function freshCode(now = new Date()) {
  for (let i = 0; i < 10; i++) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const used = await prisma.lesson.findFirst({ where: { checkinCode: code, checkinExpires: { gt: now } }, select: { id: true } });
    if (!used) return code;
  }
  throw new Error("Kod yaratib bo‘lmadi");
}
