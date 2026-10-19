import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const groupIds = student.groupStudents.map((gs) => gs.groupId);
    if (groupIds.length === 0) {
      return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
    }

    const requestedGroupId = req.nextUrl.searchParams.get("groupId");
    const targetGroupId = requestedGroupId && groupIds.includes(requestedGroupId)
      ? requestedGroupId
      : groupIds[0];

    // Fetch all enrolled groups with students & teachers
    const groups = await prisma.group.findMany({
      where: { id: { in: groupIds } },
      include: {
        course: true,
        teacher: { include: { user: true } },
        schedules: true,
        students: {
          where: { isActive: true },
          include: {
            student: { include: { user: true } },
          },
        },
      },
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

    const formatGroup = (g: any) => {
      const lessonDays = g.schedules.map((s: any) => dayMap[s.dayOfWeek] || s.dayOfWeek);
      const lessonTime = g.schedules[0]?.startTime || "18:00";
      const studentNames = g.students.map(
        (gs: any) => `${gs.student.user.firstName} ${gs.student.user.lastName.charAt(0)}.`
      );

      return {
        id: g.id,
        name: g.name,
        course_id: g.course.id,
        course_name: g.course.name,
        teacher: {
          id: g.teacher.id,
          first_name: g.teacher.user.firstName,
          last_name: g.teacher.user.lastName,
          avatar_url: g.teacher.user.avatar,
          subject: g.course.name,
        },
        lesson_time: lessonTime,
        lesson_days: lessonDays.length > 0 ? lessonDays : ["Dushanba", "Chorshanba", "Juma"],
        students_count: g.students.length,
        student_names: studentNames,
      };
    };

    const formattedGroups = groups.map(formatGroup);
    const selected = formattedGroups.find((g) => g.id === targetGroupId) || formattedGroups[0];

    return NextResponse.json({
      ...selected,
      groups: formattedGroups,
    });
  } catch (error: any) {
    console.error("Group API error:", error);
    return NextResponse.json({ error: "Guruh ma'lumotlarini yuklashda xatolik" }, { status: 500 });
  }
}
