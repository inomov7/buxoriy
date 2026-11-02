import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { prisma } from "@/lib/db";
import { closeStaleVideoRooms } from "@/lib/livekit";
import { scheduledOccurrences } from "@/lib/schedule";
import { applyOverrides, loadOverrides } from "@/lib/overrides";

export async function GET(req: NextRequest) {
  // Ustozi uzilib qolgan efirlar "jonli" bo'lib ko'rinmasin
  await closeStaleVideoRooms();
  try {
    const student = await getMobileStudent(req);
    if (!student) {
      return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
    }

    const group = student.groupStudents[0]?.group;

    // Fetch active subscription
    const sub = await prisma.subscription.findFirst({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
      include: { course: true },
    });

    // Fetch attendances for student
    const attendances = await prisma.attendance.findMany({
      where: { studentId: student.id },
    });

    const presentCount = attendances.filter((a) => a.status === "PRESENT").length;
    const attendancePercent = attendances.length > 0 ? (presentCount / attendances.length) * 100 : 100.0;

    // Fetch grades for student
    const grades = await prisma.grade.findMany({
      where: { studentId: student.id },
    });
    const avgGrade =
      grades.length > 0
        ? grades.reduce((acc, g) => acc + g.grade, 0) / grades.length
        : 0.0;

    // Check for active LiveKit VideoRoom for student's group
    const activeVideoRoom = group
      ? await prisma.videoRoom.findFirst({
          where: {
            groupId: group.id,
            endedAt: null,
          },
          orderBy: { startedAt: "desc" },
        })
      : null;

    // Fetch next / current lesson
    // Eng yaqin kelajakdagi (yoki hozir davom etayotgan) dars
    const lessonWindowStart = new Date(Date.now() - 90 * 60_000);
    const nextLessonRecord = group
      ? await prisma.lesson.findFirst({
          where: { groupId: group.id, date: { gte: lessonWindowStart } },
          orderBy: { date: "asc" },
          include: {
            teacher: { include: { user: true } },
            group: { include: { course: true } },
          },
        })
      : null;

    // Keyingi dars — jadval o‘zgarishlari (bekor/ko‘chirish) hisobga olinadi
    let scheduledDate: Date | null = null;
    if (group) {
      const now = new Date();
      const ovr = await loadOverrides([group.id], new Date(now.getTime() - 86_400_000), new Date(now.getTime() + 15 * 86_400_000));
      scheduledDate =
        applyOverrides(group.id, scheduledOccurrences(group.schedules, new Date(now.getTime() - 86_400_000), 15), ovr)
          .map((l) => l.at)
          .find((at) => at.getTime() + 90 * 60_000 > now.getTime()) ?? null;
    }
    const nextLessonDate =
      nextLessonRecord && (!scheduledDate || nextLessonRecord.date <= scheduledDate)
        ? nextLessonRecord.date
        : scheduledDate;

    let nextLesson = null;
    if (nextLessonDate && group) {
      const isLiveNow = !!activeVideoRoom;
      nextLesson = {
        id: nextLessonRecord?.id ?? `scheduled-${group.id}-${nextLessonDate.getTime()}`,
        subject: group.course.name,
        group_id: group.id,
        group_name: group.name,
        teacher: {
          id: group.teacher.id,
          first_name: group.teacher.user.firstName,
          last_name: group.teacher.user.lastName,
          avatar_url: group.teacher.user.avatar,
          subject: group.course.name,
        },
        date_time: nextLessonDate.toISOString(),
        duration_minutes: 90,
        status: isLiveNow ? "live" : "upcoming",
        video_room_id: activeVideoRoom?.livekitRoom || group.name,
      };
    }

    const isSubActive = sub ? (sub.status === "ACTIVE" && new Date(sub.endDate) > new Date()) : false;
    const subscriptionResponse = sub
      ? {
          id: sub.id,
          course_id: sub.courseId,
          course_name: sub.course.name,
          start_date: sub.startDate.toISOString(),
          end_date: sub.endDate.toISOString(),
          status: isSubActive ? "active" : "expired",
          amount: sub.course.price,
        }
      : null;

    // Build groups list from all active group memberships
    const dayMap: Record<string, string> = {
      MONDAY: "Dushanba", TUESDAY: "Seshanba", WEDNESDAY: "Chorshanba",
      THURSDAY: "Payshanba", FRIDAY: "Juma", SATURDAY: "Shanba", SUNDAY: "Yakshanba",
    };

    const groups = student.groupStudents.map((gs: any) => {
      const g = gs.group;
      const schedules = g.schedules || [];
      const lessonDays = schedules.map((s: any) => dayMap[s.dayOfWeek] || s.dayOfWeek);
      const lessonTime = schedules[0]?.startTime || "18:00";

      return {
        id: g.id,
        name: g.name,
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
        status: g.status,
      };
    });

    // Calculate progress from attendance + grades
    const progressPercent = Math.round(
      (attendancePercent * 0.4 + (avgGrade / 5) * 100 * 0.6) * 10
    ) / 10;

    // Fetch quiz homeworks stats for student's groups
    const groupIds = student.groupStudents.map((gs) => gs.groupId);
    const homeworks = await prisma.homework.findMany({
      where: { groupId: { in: groupIds } },
      orderBy: { createdAt: "desc" },
      include: {
        submissions: {
          where: { studentId: student.id },
        },
      },
    });

    const quizzes = homeworks.filter(
      (h) => Array.isArray(h.quizData) && (h.quizData as any[]).length > 0
    );
    const pendingQuizzes = quizzes.filter((q) => q.submissions.length === 0);
    const pendingQuizzesCount = pendingQuizzes.length;
    const latestQuiz = quizzes[0]
      ? {
          id: quizzes[0].id,
          title: quizzes[0].title,
          total_questions: (quizzes[0].quizData as any[]).length,
          has_submitted: quizzes[0].submissions.length > 0,
        }
      : null;

    return NextResponse.json({
      user: {
        id: student.id,
        first_name: student.user.firstName,
        last_name: student.user.lastName,
        phone: student.user.phone,
        avatar_url: student.user.avatar,
        role: "student",
        is_approved: true,
        created_at: student.createdAt.toISOString(),
      },
      subscription: subscriptionResponse,
      next_lesson: nextLesson,
      groups,
      attendance_percent: Math.round(attendancePercent * 10) / 10,
      average_grade: Math.round(avgGrade * 10) / 10,
      progress_percent: progressPercent || 0,
      unread_notifications: 0,
      pending_quizzes_count: pendingQuizzesCount,
      latest_quiz: latestQuiz,
    });
  } catch (error: any) {
    console.error("Dashboard error:", error);
    return NextResponse.json(
      { error: "Dashboard ma'lumotlarini yuklashda xatolik" },
      { status: 500 }
    );
  }
}
