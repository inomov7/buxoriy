import { NextRequest, NextResponse } from "next/server";
import type { DayOfWeek } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { telegramToUsers } from "@/lib/telegram";
import { dateKey } from "@/lib/overrides";
import { conflictText, findConflicts } from "@/lib/timetable";

const DAY_OF: DayOfWeek[] = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Yaqin 30 kundagi dars o‘zgarishlari. */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const rows = await prisma.lessonOverride.findMany({
    where: { date: { gte: dateKey(new Date()) } },
    include: { group: { select: { name: true, teacher: { select: { user: { select: { firstName: true, lastName: true } } } } } } },
    orderBy: { date: "asc" },
    take: 100,
  });
  const subIds = rows.map((r) => r.substituteTeacherId).filter((x): x is string => !!x);
  const subs = new Map(
    (await prisma.teacher.findMany({ where: { id: { in: subIds } }, select: { id: true, user: { select: { firstName: true, lastName: true } } } })).map((t) => [t.id, `${t.user.firstName} ${t.user.lastName}`.trim()])
  );
  return NextResponse.json(
    rows.map((r) => ({
      id: r.id,
      groupId: r.groupId,
      group: r.group.name,
      teacher: `${r.group.teacher.user.firstName} ${r.group.teacher.user.lastName}`.trim(),
      date: r.date,
      kind: r.kind,
      newStart: r.newStart,
      newEnd: r.newEnd,
      substitute: r.substituteTeacherId ? subs.get(r.substituteTeacherId) ?? null : null,
      reason: r.reason,
    }))
  );
}

/**
 * { groupId, date: "YYYY-MM-DD", kind: CANCEL | MOVE | SUBSTITUTE, newStart?, newEnd?, substituteTeacherId?, reason? }
 * Shu sana guruh jadvalidagi dars kuni bo‘lishi kerak. O‘quvchilar va ustoz(lar)ga xabar boradi.
 */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const group = await prisma.group.findFirst({
    where: { id: String(body.groupId ?? ""), status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      teacherId: true,
      roomId: true,
      teacher: { select: { userId: true } },
      course: { select: { name: true } },
      schedules: { select: { dayOfWeek: true, startTime: true, endTime: true } },
    },
  });
  if (!group) return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  if (!date) return NextResponse.json({ error: "Sanani tanlang" }, { status: 400 });
  const day = new Date(`${date}T00:00:00`);
  if (date < dateKey(new Date())) return NextResponse.json({ error: "O‘tgan sana uchun o‘zgarish kiritib bo‘lmaydi" }, { status: 400 });
  const sched = group.schedules.find((s) => s.dayOfWeek === DAY_OF[day.getDay()]);
  if (!sched) return NextResponse.json({ error: "Bu sanada guruhning darsi yo‘q (jadvalga qarang)" }, { status: 400 });
  const kind = body.kind;
  if (!["CANCEL", "MOVE", "SUBSTITUTE"].includes(kind)) return NextResponse.json({ error: "O‘zgarish turini tanlang" }, { status: 400 });
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) || null : null;

  let newStart: Date | null = null;
  let newEnd: Date | null = null;
  let substituteTeacherId: string | null = null;
  let subUserId: string | null = null;
  if (kind === "MOVE") {
    newStart = body.newStart ? new Date(body.newStart) : null;
    newEnd = body.newEnd ? new Date(body.newEnd) : null;
    if (!newStart || Number.isNaN(newStart.getTime()) || newStart < new Date()) return NextResponse.json({ error: "Yangi vaqt kelajakda bo‘lsin" }, { status: 400 });
    if (!newEnd || Number.isNaN(newEnd.getTime()) || newEnd <= newStart) {
      const [sh, sm] = sched.startTime.split(":").map(Number);
      const [eh, em] = sched.endTime.split(":").map(Number);
      newEnd = new Date(newStart.getTime() + (eh * 60 + em - sh * 60 - sm) * 60_000);
    }
    const conflicts = await findConflicts({
      groupId: group.id,
      teacherId: group.teacherId,
      roomId: group.roomId,
      slot: { days: [DAY_OF[newStart.getDay()]], startTime: hm(newStart), endTime: hm(newEnd) },
    });
    if (conflicts.length) return NextResponse.json({ error: conflictText(conflicts), conflicts }, { status: 409 });
  }
  if (kind === "SUBSTITUTE") {
    const t = await prisma.teacher.findFirst({ where: { id: String(body.substituteTeacherId ?? ""), user: { isActive: true } }, select: { id: true, userId: true } });
    if (!t || t.id === group.teacherId) return NextResponse.json({ error: "Boshqa ustozni tanlang" }, { status: 400 });
    const conflicts = (await findConflicts({ teacherId: t.id, roomId: null, slot: { days: [sched.dayOfWeek], startTime: sched.startTime, endTime: sched.endTime } })).filter(
      (c) => c.kind === "teacher"
    );
    if (conflicts.length) return NextResponse.json({ error: `${conflictText(conflicts)} — o‘rinbosar bu vaqtda band`, conflicts }, { status: 409 });
    substituteTeacherId = t.id;
    subUserId = t.userId;
  }

  const row = await prisma.lessonOverride.upsert({
    where: { groupId_date: { groupId: group.id, date } },
    update: { kind, newStart, newEnd, substituteTeacherId, reason, createdById: session.userId },
    create: { groupId: group.id, date, kind, newStart, newEnd, substituteTeacherId, reason, createdById: session.userId },
  });

  const students = (
    await prisma.groupStudent.findMany({ where: { groupId: group.id, isActive: true, student: { user: { isActive: true } } }, select: { student: { select: { userId: true } } } })
  ).map((x) => x.student.userId);
  const when = `${day.toLocaleDateString("ru-RU")} ${sched.startTime}`;
  const text =
    kind === "CANCEL"
      ? `${group.course.name}: ${when} darsi bekor qilindi${reason ? ` (${reason})` : ""}.`
      : kind === "MOVE"
        ? `${group.course.name}: ${when} darsi ${newStart!.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} ga ko‘chirildi.`
        : `${group.course.name}: ${when} darsini o‘rinbosar ustoz o‘tadi.`;
  await notifyUsers([...students, group.teacher.userId, ...(subUserId ? [subUserId] : [])], { type: "VIDEO_LESSON", title: "Dars jadvali o‘zgardi", body: text }).catch(() => 0);
  await telegramToUsers(students, `📅 ${text}`).catch(() => 0);
  await audit(session.userId, "LESSON_OVERRIDE", "Group", group.id, { newValue: { date, kind, newStart, substituteTeacherId, reason } });
  return NextResponse.json({ id: row.id }, { status: 201 });
}

