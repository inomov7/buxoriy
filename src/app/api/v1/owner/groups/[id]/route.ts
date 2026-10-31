import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { conflictText, findConflicts, parseWeekly } from "@/lib/timetable";
import { seatFreed } from "@/lib/waitlist";

type Params = { params: Promise<{ id: string }> };

/**
 * Guruhni tahrirlash: { name?, teacherId?, roomId? (null — xonasiz), maxStudents?, status?, branchId?,
 * days?: DayOfWeek[], startTime?, endTime? } — jadval berilsa to‘liq almashtiriladi.
 * Ustoz yoki xona shu vaqtda boshqa guruhda band bo‘lsa — 409.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const group = await prisma.group.findUnique({
    where: { id },
    select: { id: true, name: true, teacherId: true, roomId: true, maxStudents: true, status: true, schedules: { select: { dayOfWeek: true, startTime: true, endTime: true } } },
  });
  if (!group) return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: Prisma.GroupUncheckedUpdateInput = {};

  if (typeof body.name === "string") {
    if (!body.name.trim()) return NextResponse.json({ error: "Guruh nomi bo‘sh bo‘lmasin" }, { status: 400 });
    data.name = body.name.trim().slice(0, 80);
  }
  let teacherId = group.teacherId;
  if (typeof body.teacherId === "string" && body.teacherId !== group.teacherId) {
    const t = await prisma.teacher.findFirst({ where: { id: body.teacherId, user: { isActive: true } }, select: { id: true } });
    if (!t) return NextResponse.json({ error: "Ustoz topilmadi" }, { status: 404 });
    teacherId = t.id;
    data.teacherId = t.id;
  }
  let roomId = group.roomId;
  if (body.roomId !== undefined) {
    if (!body.roomId) {
      roomId = null;
      data.roomId = null;
      data.room = null;
    } else {
      const r = await prisma.room.findFirst({ where: { id: String(body.roomId), isActive: true }, select: { id: true, name: true } });
      if (!r) return NextResponse.json({ error: "Xona topilmadi" }, { status: 404 });
      roomId = r.id;
      data.roomId = r.id;
      data.room = r.name;
    }
  }
  if (body.maxStudents !== undefined) {
    const m = Math.round(Number(body.maxStudents));
    if (!Number.isInteger(m) || m < 1 || m > 500) return NextResponse.json({ error: "O‘quvchilar soni 1–500" }, { status: 400 });
    data.maxStudents = m;
  }
  if (["ACTIVE", "INACTIVE", "COMPLETED"].includes(body.status)) data.status = body.status;
  if (body.branchId !== undefined) {
    if (!body.branchId) data.branchId = null;
    else {
      const b = await prisma.branch.findFirst({ where: { id: String(body.branchId), isActive: true }, select: { id: true } });
      if (!b) return NextResponse.json({ error: "Filial topilmadi" }, { status: 404 });
      data.branchId = b.id;
    }
  }

  const weekly = parseWeekly(body);
  if (weekly && "error" in weekly) return NextResponse.json({ error: weekly.error }, { status: 400 });
  // Ustoz yoki xona o‘zgarsa — eski jadval bo‘yicha ham tekshiramiz
  const slot =
    weekly ??
    (group.schedules[0] && (teacherId !== group.teacherId || roomId !== group.roomId)
      ? { days: group.schedules.map((s) => s.dayOfWeek), startTime: group.schedules[0].startTime, endTime: group.schedules[0].endTime }
      : null);
  const willBeActive = (data.status ?? group.status) === "ACTIVE";
  if (slot && willBeActive) {
    const conflicts = await findConflicts({ groupId: id, teacherId, roomId, slot });
    if (conflicts.length) return NextResponse.json({ error: conflictText(conflicts), conflicts }, { status: 409 });
  }

  await prisma.$transaction([
    prisma.group.update({ where: { id }, data }),
    ...(weekly
      ? [
          prisma.schedule.deleteMany({ where: { groupId: id } }),
          prisma.schedule.createMany({ data: weekly.days.map((d) => ({ groupId: id, dayOfWeek: d, startTime: weekly.startTime, endTime: weekly.endTime })) }),
        ]
      : []),
  ]);
  await audit(session.userId, "GROUP_UPDATE", "Group", id, {
    oldValue: { name: group.name, teacherId: group.teacherId, roomId: group.roomId, schedule: group.schedules },
    newValue: { ...data, ...(weekly ? { schedule: weekly } : {}) },
  });
  if (typeof data.maxStudents === "number" && data.maxStudents > group.maxStudents) void seatFreed(id).catch(() => 0);
  return NextResponse.json({ ok: true });
}
