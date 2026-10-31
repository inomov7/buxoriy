import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { LATE_AFTER_MIN } from "@/lib/checkin";
import { checkLimit, hit } from "@/lib/rate-limit";

const DAY = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

/** O‘quvchi darsga keldi: { code } — ustoz ekranidagi 6 xonali kod (yoki QR). */
export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });

  // Kodni taxmin qilishdan himoya: 10 daqiqada 8 urinish
  const key = `checkin:${student.id}`;
  const limit = checkLimit(key, 8);
  if (limit.blocked) return NextResponse.json({ error: `Juda ko‘p urinish. ${Math.ceil(limit.retryAfter / 60)} daqiqadan keyin qayta urining` }, { status: 429 });

  const { code } = await req.json().catch(() => ({}));
  const clean = typeof code === "string" ? code.replace(/\D/g, "") : "";
  if (clean.length !== 6) return NextResponse.json({ error: "6 xonali kodni kiriting" }, { status: 400 });

  const now = new Date();
  const groupIds = student.groupStudents.map((g) => g.groupId);
  const lesson = await prisma.lesson.findFirst({
    where: { checkinCode: clean, checkinExpires: { gt: now }, groupId: { in: groupIds } },
    select: { id: true, groupId: true },
  });
  if (!lesson) {
    hit(key, 10 * 60_000);
    return NextResponse.json({ error: "Kod noto‘g‘ri yoki muddati o‘tgan" }, { status: 400 });
  }

  const group = student.groupStudents.find((g) => g.groupId === lesson.groupId)!.group;
  const today = group.schedules.find((s) => s.dayOfWeek === DAY[now.getDay()]);
  let status: "PRESENT" | "LATE" = "PRESENT";
  if (today) {
    const [h, m] = today.startTime.split(":").map(Number);
    const start = new Date(now);
    start.setHours(h, m, 0, 0);
    if (now.getTime() > start.getTime() + LATE_AFTER_MIN * 60_000) status = "LATE";
  }
  const existing = await prisma.attendance.findUnique({ where: { lessonId_studentId: { lessonId: lesson.id, studentId: student.id } }, select: { status: true } });
  // Ustoz allaqachon "keldi" deb belgilagan bo‘lsa — o‘zgartirmaymiz
  if (!existing || existing.status === "ABSENT") {
    await prisma.attendance.upsert({
      where: { lessonId_studentId: { lessonId: lesson.id, studentId: student.id } },
      update: { status, note: "Kod orqali" },
      create: { lessonId: lesson.id, studentId: student.id, status, note: "Kod orqali" },
    });
  }
  return NextResponse.json({ ok: true, group: group.name, status: existing && existing.status !== "ABSENT" ? existing.status : status });
}
