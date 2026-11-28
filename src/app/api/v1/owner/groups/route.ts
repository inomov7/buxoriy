import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { conflictText, findConflicts, parseWeekly } from "@/lib/timetable";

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
      const time = g.schedules[0] ? `${g.schedules[0].startTime} - ${g.schedules[0].endTime}` : "";

      return {
        id: g.id,
        name: g.name,
        courseName: g.course.name,
        teacherName: `${g.teacher.user.firstName} ${g.teacher.user.lastName}`,
        room: g.room || "",
        roomId: g.roomId,
        teacherId: g.teacherId,
        courseId: g.courseId,
        // Jadval bo‘lmasa bo‘sh — sahifa "Jadval belgilanmagan" deb ko‘rsatadi
        scheduleDays: days,
        scheduleTime: time,
        schedule: g.schedules[0]
          ? { days: g.schedules.map((s) => s.dayOfWeek), startTime: g.schedules[0].startTime, endTime: g.schedules[0].endTime }
          : null,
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
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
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

    // Xona (ro‘yxatdan) va haftalik jadval; ustoz yoki xona band bo‘lsa — rad etiladi
    const roomRef =
      typeof body.roomId === "string" && body.roomId ? await prisma.room.findFirst({ where: { id: body.roomId, isActive: true }, select: { id: true, name: true } }) : null;
    const weekly = parseWeekly(body);
    if (weekly && "error" in weekly) return NextResponse.json({ error: weekly.error }, { status: 400 });
    if (weekly) {
      const conflicts = await findConflicts({ teacherId: finalTeacherId, roomId: roomRef?.id ?? null, slot: weekly });
      if (conflicts.length) return NextResponse.json({ error: conflictText(conflicts), conflicts }, { status: 409 });
    }

    const group = await prisma.group.create({
      data: {
        name,
        courseId: finalCourseId,
        teacherId: finalTeacherId,
        roomId: roomRef?.id ?? null,
        ...(weekly
          ? { schedules: { create: weekly.days.map((d) => ({ dayOfWeek: d, startTime: weekly.startTime, endTime: weekly.endTime })) } }
          : {}),
        room: roomRef?.name ?? (room || null),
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
