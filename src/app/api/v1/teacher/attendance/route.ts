import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { canAccessGroup, forbidden, groupScope } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const groupId = req.nextUrl.searchParams.get("groupId");

    // Fetch lessons and attendance
    const lessons = await prisma.lesson.findMany({
      where: { ...(groupId ? { groupId } : {}), group: groupScope(session) },
      include: {
        attendances: {
          include: {
            student: {
              include: {
                user: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                  },
                },
              },
            },
          },
        },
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
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { date: "desc" },
    });

    return NextResponse.json(lessons);
  } catch (error: any) {
    console.error("Teacher attendance GET error:", error);
    return NextResponse.json({ error: "Davomatni yuklashda xatolik" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { lessonId: incomingLessonId, groupId, date, attendances } = body;

    // Support batch saving of attendances
    if (Array.isArray(attendances) && attendances.length > 0) {
      let lessonId = incomingLessonId;

      if (!lessonId) {
        let group = null;
        if (groupId) {
          group = await prisma.group.findFirst({
            where: { OR: [{ id: groupId }, { name: groupId }] },
            include: { teacher: true },
          });
        }
        if (group) {
          const lessonDate = date ? new Date(date) : new Date();
          const startOfDay = new Date(lessonDate);
          startOfDay.setHours(0, 0, 0, 0);
          const endOfDay = new Date(lessonDate);
          endOfDay.setHours(23, 59, 59, 999);

          let lesson = await prisma.lesson.findFirst({
            where: {
              groupId: group.id,
              date: { gte: startOfDay, lte: endOfDay },
            },
          });

          if (!lesson) {
            lesson = await prisma.lesson.create({
              data: {
                groupId: group.id,
                teacherId: group.teacherId,
                date: lessonDate,
                topic: "Dars",
              },
            });
          }
          lessonId = lesson.id;
        }
      }

      if (!lessonId) {
        return NextResponse.json({ error: "Guruh yoki dars topilmadi" }, { status: 400 });
      }

      const targetLesson = await prisma.lesson.findUnique({
        where: { id: lessonId },
        select: { groupId: true },
      });
      if (!targetLesson || !(await canAccessGroup(session, targetLesson.groupId))) {
        return forbidden();
      }
      // Faqat shu guruh o'quvchilari uchun davomat yoziladi
      const memberIds = new Set(
        (
          await prisma.groupStudent.findMany({
            where: { groupId: targetLesson.groupId },
            select: { studentId: true },
          })
        ).map((m) => m.studentId)
      );

      const results = [];
      for (const item of attendances) {
        if (!item.studentId || !memberIds.has(item.studentId)) continue;
        const mappedStatus =
          item.status === "LATE" ? "LATE" : item.status === "ABSENT" ? "ABSENT" : "PRESENT";

        const att = await prisma.attendance.upsert({
          where: {
            lessonId_studentId: {
              lessonId,
              studentId: item.studentId,
            },
          },
          update: {
            status: mappedStatus,
            note: item.note || null,
          },
          create: {
            lessonId,
            studentId: item.studentId,
            status: mappedStatus,
            note: item.note || null,
          },
        });

        // Also save grade if provided (1..5)
        if (item.grade !== undefined && item.grade !== null && item.grade !== "") {
          const numGrade = Number(item.grade);
          if (numGrade >= 1 && numGrade <= 5) {
            const existingGrade = await prisma.grade.findFirst({
              where: { lessonId, studentId: item.studentId },
            });
            if (existingGrade) {
              await prisma.grade.update({
                where: { id: existingGrade.id },
                data: { grade: numGrade },
              });
            } else {
              await prisma.grade.create({
                data: {
                  lessonId,
                  studentId: item.studentId,
                  teacherId: session?.userId || null,
                  grade: numGrade,
                },
              });
            }
          }
        }

        results.push(att);
      }

      return NextResponse.json({ success: true, count: results.length });
    }

    const { studentId, status, note } = body;

    if (!incomingLessonId || !studentId || !status) {
      return NextResponse.json({ error: "Dars, o'quvchi va holat ko'rsatilishi shart" }, { status: 400 });
    }
    if (!["PRESENT", "ABSENT", "LATE"].includes(status)) {
      return NextResponse.json({ error: "Davomat holati noto'g'ri" }, { status: 400 });
    }

    const singleLesson = await prisma.lesson.findUnique({
      where: { id: incomingLessonId },
      select: { groupId: true },
    });
    if (!singleLesson || !(await canAccessGroup(session, singleLesson.groupId))) return forbidden();
    const isMember = await prisma.groupStudent.findFirst({
      where: { groupId: singleLesson.groupId, studentId },
      select: { id: true },
    });
    if (!isMember) {
      return NextResponse.json({ error: "O'quvchi bu guruhda emas" }, { status: 400 });
    }

    const attendance = await prisma.attendance.upsert({
      where: {
        lessonId_studentId: {
          lessonId: incomingLessonId,
          studentId,
        },
      },
      update: {
        status,
        note: note || null,
      },
      create: {
        lessonId: incomingLessonId,
        studentId,
        status,
        note: note || null,
      },
    });

    return NextResponse.json({ success: true, attendance });
  } catch (error: any) {
    console.error("Teacher attendance POST error:", error);
    return NextResponse.json({ error: "Davomatni saqlashda xatolik yuz berdi" }, { status: 500 });
  }
}
