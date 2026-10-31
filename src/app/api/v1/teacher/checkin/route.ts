import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { authorize, canAccessGroup } from "@/lib/api-auth";
import { CHECKIN_TTL_MIN, freshCode, todayLesson } from "@/lib/checkin";

/**
 * Davomat kodi: { groupId } — bugungi dars uchun 6 xonali kod (va uning QR rasmi) yaratadi.
 * O‘quvchi ilovada kodni kiritadi — davomat o‘zi belgilanadi. Qayta bosilsa yangi kod.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["TEACHER", "OWNER"]);
  if (error) return error;
  const { groupId } = await req.json().catch(() => ({}));
  if (typeof groupId !== "string" || !(await canAccessGroup(session, groupId))) {
    return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
  }
  const group = await prisma.group.findUnique({ where: { id: groupId }, select: { id: true, teacherId: true, name: true } });
  if (!group) return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
  const now = new Date();
  const lesson = await todayLesson(group, now);
  const code = await freshCode(now);
  const expires = new Date(now.getTime() + CHECKIN_TTL_MIN * 60_000);
  await prisma.lesson.update({ where: { id: lesson.id }, data: { checkinCode: code, checkinExpires: expires } });
  const qr = await QRCode.toDataURL(code, { margin: 1, width: 320 });
  return NextResponse.json({ lessonId: lesson.id, group: group.name, code, expiresAt: expires, qr });
}

/** ?lessonId — kim belgilandi (ekranda jonli ro‘yxat). */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["TEACHER", "OWNER"]);
  if (error) return error;
  const lessonId = req.nextUrl.searchParams.get("lessonId") ?? "";
  const lesson = await prisma.lesson.findUnique({ where: { id: lessonId }, select: { groupId: true, checkinExpires: true } });
  if (!lesson || !(await canAccessGroup(session, lesson.groupId))) return NextResponse.json({ error: "Dars topilmadi" }, { status: 404 });
  const [members, marks] = await Promise.all([
    prisma.groupStudent.count({ where: { groupId: lesson.groupId, isActive: true } }),
    prisma.attendance.findMany({
      where: { lessonId },
      select: { status: true, updatedAt: true, student: { select: { user: { select: { firstName: true, lastName: true } } } } },
      orderBy: { updatedAt: "desc" },
    }),
  ]);
  return NextResponse.json({
    members,
    expired: !lesson.checkinExpires || lesson.checkinExpires < new Date(),
    present: marks
      .filter((m) => m.status !== "ABSENT")
      .map((m) => ({ name: `${m.student.user.firstName} ${m.student.user.lastName}`.trim(), status: m.status, at: m.updatedAt })),
  });
}
