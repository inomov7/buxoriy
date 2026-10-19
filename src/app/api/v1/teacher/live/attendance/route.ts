import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { authorize, canAccessGroup, forbidden } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;
    const room = req.nextUrl.searchParams.get("room");
    if (!room) {
      return NextResponse.json({ error: "Xona nomi ko'rsatilmadi" }, { status: 400 });
    }

    const decodedRoom = decodeURIComponent(room).trim();

    // 1. Find group by room name or id
    let group = await prisma.group.findFirst({
      where: {
        OR: [
          { name: decodedRoom },
          { id: decodedRoom },
          { name: { contains: decodedRoom } },
        ],
      },
      include: {
        course: true,
        students: {
          where: { isActive: true },
          include: {
            student: {
              include: {
                user: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    avatar: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!group) {
      // Fallback: check VideoRoom to find associated group
      const vr = await prisma.videoRoom.findFirst({
        where: { livekitRoom: decodedRoom },
        include: {
          group: {
            include: {
              course: true,
              students: {
                where: { isActive: true },
                include: {
                  student: {
                    include: {
                      user: {
                        select: {
                          id: true,
                          firstName: true,
                          lastName: true,
                          avatar: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      group = vr?.group || null;
    }

    if (!group) {
      return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
    }
    if (!(await canAccessGroup(session, group.id))) return forbidden();

    // 2. Check for today's lesson and existing attendance & grades
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const todayLesson = await prisma.lesson.findFirst({
      where: {
        groupId: group.id,
        date: { gte: todayStart, lte: todayEnd },
      },
      include: {
        attendances: true,
        grades: true,
      },
    });

    const students = group.students.map((gs) => {
      const existingAtt = todayLesson?.attendances.find((a) => a.studentId === gs.studentId);
      const existingGrade = todayLesson?.grades.find((g) => g.studentId === gs.studentId);

      return {
        studentId: gs.student.id,
        name: `${gs.student.user.firstName} ${gs.student.user.lastName}`,
        avatar: gs.student.user.avatar,
        status: existingAtt ? existingAtt.status : "PRESENT",
        grade: existingGrade ? existingGrade.grade : 5,
        note: existingAtt?.note || existingGrade?.comment || "",
      };
    });

    return NextResponse.json({
      groupId: group.id,
      groupName: group.name,
      courseName: group.course.name,
      lessonId: todayLesson?.id || null,
      lessonTopic: todayLesson?.topic || `Jonli dars: ${group.name}`,
      students,
    });
  } catch (error: any) {
    console.error("Live attendance GET error:", error);
    return NextResponse.json(
      { error: "Davomat ma'lumotlarini yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;
    const body = await req.json().catch(() => ({}));
    const { room, groupId: incomingGroupId, lessonTopic, records } = body;

    if (!Array.isArray(records) || records.length === 0) {
      return NextResponse.json(
        { error: "Saqlash uchun o'quvchilar ro'yxati topilmadi" },
        { status: 400 }
      );
    }

    // 1. Find group
    let group = null;
    if (incomingGroupId) {
      group = await prisma.group.findUnique({
        where: { id: incomingGroupId },
        include: { teacher: true },
      });
    }

    if (!group && room) {
      const decodedRoom = decodeURIComponent(room).trim();
      group = await prisma.group.findFirst({
        where: {
          OR: [
            { name: decodedRoom },
            { id: decodedRoom },
            { name: { contains: decodedRoom } },
          ],
        },
        include: { teacher: true },
      });
    }

    if (!group) {
      return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
    }

    if (!(await canAccessGroup(session, group.id))) return forbidden();

    // 2. Davomatni belgilagan foydalanuvchi
    const teacherUserId = session.userId;

    // 3. Find or create today's lesson
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    let lesson = await prisma.lesson.findFirst({
      where: {
        groupId: group.id,
        date: { gte: todayStart, lte: todayEnd },
      },
    });

    if (!lesson) {
      lesson = await prisma.lesson.create({
        data: {
          groupId: group.id,
          teacherId: group.teacherId,
          date: new Date(),
          topic: lessonTopic || `Jonli dars: ${group.name}`,
        },
      });
    }

    // 4. Batch upsert attendance & grades
    let savedAttendanceCount = 0;
    let savedGradeCount = 0;

    // Faqat shu guruh o'quvchilari
    const members = await prisma.groupStudent.findMany({
      where: { groupId: group.id },
      select: { studentId: true, student: { select: { userId: true } } },
    });
    const memberUser = new Map(members.map((m) => [m.studentId, m.student.userId]));
    const gradedUsers: { userId: string; grade: number }[] = [];

    for (const rec of records) {
      if (!rec.studentId || !memberUser.has(rec.studentId)) continue;

      const attStatus =
        rec.status === "ABSENT" ? "ABSENT" : rec.status === "LATE" ? "LATE" : "PRESENT";

      // Attendance
      await prisma.attendance.upsert({
        where: {
          lessonId_studentId: {
            lessonId: lesson.id,
            studentId: rec.studentId,
          },
        },
        update: {
          status: attStatus,
          note: rec.note || null,
        },
        create: {
          lessonId: lesson.id,
          studentId: rec.studentId,
          status: attStatus,
          note: rec.note || null,
        },
      });
      savedAttendanceCount++;

      // If student was present, save/update their 1-5 scale grade
      if (attStatus === "PRESENT" && rec.grade !== undefined && rec.grade !== null) {
        const numericGrade = Math.min(5, Math.max(1, Math.round(Number(rec.grade))));

        const existingGrade = await prisma.grade.findFirst({
          where: {
            lessonId: lesson.id,
            studentId: rec.studentId,
          },
        });

        if (existingGrade) {
          await prisma.grade.update({
            where: { id: existingGrade.id },
            data: {
              grade: numericGrade,
              teacherId: teacherUserId,
              comment: rec.note || "Jonli efirdagi bilim darajasi (1-5 ballik baholash)",
            },
          });
        } else {
          await prisma.grade.create({
            data: {
              lessonId: lesson.id,
              studentId: rec.studentId,
              teacherId: teacherUserId,
              grade: numericGrade,
              comment: rec.note || "Jonli efirdagi bilim darajasi (1-5 ballik baholash)",
            },
          });
        }
        savedGradeCount++;
        gradedUsers.push({ userId: memberUser.get(rec.studentId)!, grade: numericGrade });
      } else if (attStatus === "ABSENT") {
        // If marked absent, remove any previously assigned grade for this lesson
        await prisma.grade.deleteMany({
          where: {
            lessonId: lesson.id,
            studentId: rec.studentId,
          },
        });
      }
    }

    for (const g of gradedUsers) {
      void notifyUsers([g.userId], {
        type: "GRADE",
        title: "Yangi baho",
        body: `${group.name}: jonli darsdagi bahoyingiz — ${g.grade}`,
        data: { screen: "grades" },
      }).catch((e) => console.error("Grade notify error:", e));
    }

    return NextResponse.json({
      success: true,
      lessonId: lesson.id,
      savedAttendanceCount,
      savedGradeCount,
      message: "Davomat va 5 ballik baholar bazaga muvaffaqiyatli saqlandi!",
    });
  } catch (error: any) {
    console.error("Live attendance POST error:", error);
    return NextResponse.json(
      { error: "Davomat va baholarni saqlashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
