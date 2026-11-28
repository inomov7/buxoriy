import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/** To'lov formasi uchun: faol o'quvchilar, ularning kurslari va joriy abonement muddati. */
export async function GET() {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;

  const [students, courses] = await Promise.all([
    prisma.student.findMany({
      where: { user: { isActive: true } },
      select: {
        id: true,
        discountPercent: true,
        user: { select: { firstName: true, lastName: true, phone: true } },
        groupStudents: {
          where: { isActive: true },
          select: { group: { select: { id: true, name: true, courseId: true, teacher: { select: { user: { select: { firstName: true, lastName: true } } } } } } },
        },
        subscriptions: {
          where: { status: "ACTIVE" },
          select: { courseId: true, endDate: true },
          orderBy: { endDate: "desc" },
        },
      },
      orderBy: { user: { firstName: "asc" } },
    }),
    prisma.course.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        price: true,
        subscriptionDays: true,
        tariffs: { where: { isActive: true }, select: { id: true, name: true, months: true, price: true }, orderBy: { sortOrder: "asc" } },
        groups: {
          where: { status: "ACTIVE" },
          select: { id: true, name: true, teacher: { select: { user: { select: { firstName: true, lastName: true } } } } },
          orderBy: { name: "asc" },
        },
      },
      orderBy: { name: "asc" },
    }),
  ]);

  return NextResponse.json({
    courses: courses.map(({ groups, ...c }) => ({
      ...c,
      groups: groups.map((g) => ({ id: g.id, name: g.name, teacher: `${g.teacher.user.firstName} ${g.teacher.user.lastName}`.trim() })),
    })),
    students: students.map((s) => ({
      id: s.id,
      name: `${s.user.firstName} ${s.user.lastName}`,
      phone: s.user.phone,
      discountPercent: s.discountPercent,
      groups: s.groupStudents.map((g) => g.group.name),
      groupOptions: s.groupStudents.map((g) => ({
        id: g.group.id,
        name: g.group.name,
        courseId: g.group.courseId,
        teacher: `${g.group.teacher.user.firstName} ${g.group.teacher.user.lastName}`.trim(),
      })),
      courseIds: [...new Set(s.groupStudents.map((g) => g.group.courseId))],
      subscriptions: s.subscriptions.map((x) => ({ courseId: x.courseId, endDate: x.endDate.toISOString() })),
    })),
  });
}
