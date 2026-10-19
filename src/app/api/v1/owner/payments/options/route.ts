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
        user: { select: { firstName: true, lastName: true, phone: true } },
        groupStudents: {
          where: { isActive: true },
          select: { group: { select: { name: true, courseId: true } } },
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
      select: { id: true, name: true, price: true, subscriptionDays: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return NextResponse.json({
    courses,
    students: students.map((s) => ({
      id: s.id,
      name: `${s.user.firstName} ${s.user.lastName}`,
      phone: s.user.phone,
      groups: s.groupStudents.map((g) => g.group.name),
      courseIds: [...new Set(s.groupStudents.map((g) => g.group.courseId))],
      subscriptions: s.subscriptions.map((x) => ({ courseId: x.courseId, endDate: x.endDate.toISOString() })),
    })),
  });
}
