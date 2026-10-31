import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/** Haftalik dars jadvali: faol guruhlar darslari (kun, vaqt, xona, ustoz, kurs). */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const groups = await prisma.group.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      room: true,
      roomId: true,
      maxStudents: true,
      course: { select: { name: true } },
      teacher: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
      schedules: { select: { dayOfWeek: true, startTime: true, endTime: true } },
      _count: { select: { students: { where: { isActive: true } } } },
    },
  });
  const lessons = groups.flatMap((g) =>
    g.schedules.map((s) => ({
      groupId: g.id,
      group: g.name,
      course: g.course.name,
      teacherId: g.teacher.id,
      teacher: `${g.teacher.user.firstName} ${g.teacher.user.lastName}`.trim(),
      roomId: g.roomId,
      room: g.room,
      day: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      students: g._count.students,
      capacity: g.maxStudents,
    }))
  );
  return NextResponse.json({
    lessons: lessons.sort((a, b) => a.startTime.localeCompare(b.startTime)),
    withoutSchedule: groups.filter((g) => g.schedules.length === 0).map((g) => ({ id: g.id, name: g.name })),
  });
}
