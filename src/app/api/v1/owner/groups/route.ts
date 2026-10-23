import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const groups = await prisma.group.findMany({
      include: {
        course: true,
        teacher: { include: { user: true } },
        students: { where: { isActive: true } },
        schedules: true,
        branch: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const dayMap: Record<string, string> = {
      MONDAY: "Dushanba",
      TUESDAY: "Seshanba",
      WEDNESDAY: "Chorshanba",
      THURSDAY: "Payshanba",
      FRIDAY: "Juma",
      SATURDAY: "Shanba",
      SUNDAY: "Yakshanba",
    };

    const formatted = groups.map((g) => {
      const days = g.schedules.map((s) => dayMap[s.dayOfWeek] || s.dayOfWeek).join(", ");
      const time = g.schedules[0] ? `${g.schedules[0].startTime} - ${g.schedules[0].endTime}` : "18:00 - 19:30";

      return {
        id: g.id,
        name: g.name,
        courseName: g.course.name,
        teacherName: `${g.teacher.user.firstName} ${g.teacher.user.lastName}`,
        room: g.room || "101-xona",
        scheduleDays: days || "Dush / Chor / Juma",
        scheduleTime: time,
        studentsCount: g.students.length,
        maxStudents: g.maxStudents || 20,
        status: g.status,
        startDate: g.startDate.toLocaleDateString("ru-RU"),
        branchId: g.branch?.id ?? null,
        branchName: g.branch?.name ?? null,
      };
    });

    return NextResponse.json(formatted);
  } catch (error: any) {
    console.error("Owner groups GET error:", error);
    return NextResponse.json({ error: "Guruhlarni yuklashda xatolik" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json();
    const { name, courseId, teacherId, room, maxStudents, startDate } = body;
    // Filial — faqat shu markaznikidan (markaz filtri avtomatik)
    const branch =
      typeof body.branchId === "string" && body.branchId
        ? await prisma.branch.findFirst({ where: { id: body.branchId, isActive: true }, select: { id: true } })
        : null;
    let finalCourseId = courseId;
    if (!finalCourseId) {
      const c = await prisma.course.findFirst();
      finalCourseId = c?.id;
    }

    let finalTeacherId = teacherId;
    if (!finalTeacherId) {
      const t = await prisma.teacher.findFirst();
      finalTeacherId = t?.id;
    }

    if (!name || !finalCourseId || !finalTeacherId) {
      return NextResponse.json({ error: "Guruh nomi kiritilishi shart" }, { status: 400 });
    }

    const group = await prisma.group.create({
      data: {
        name,
        courseId: finalCourseId,
        teacherId: finalTeacherId,
        room: room || "101-xona",
        maxStudents: Number(maxStudents) || 16,
        branchId: branch?.id ?? null,
        startDate: startDate ? new Date(startDate) : new Date(),
        status: "ACTIVE",
      },
    });

    await audit(session.userId, "GROUP_CREATE", "Group", group.id, { newValue: { name: group.name } });

    return NextResponse.json({ success: true, groupId: group.id }, { status: 201 });
  } catch (error: any) {
    console.error("Owner groups POST error:", error);
    return NextResponse.json({ error: "Guruhni yaratishda xatolik yuz berdi" }, { status: 500 });
  }
}
