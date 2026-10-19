import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const grades = await prisma.grade.findMany({
      include: {
        student: {
          include: {
            user: true,
          },
        },
        lesson: {
          include: {
            group: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = grades.map((g) => ({
      id: g.id,
      studentName: `${g.student.user.firstName} ${g.student.user.lastName}`,
      groupName: g.lesson.group.name,
      topic: g.lesson.topic || "Dars mavzusi",
      grade: g.grade,
      maxGrade: 100,
      date: new Date(g.createdAt).toLocaleDateString("uz-UZ"),
      type: "EXAM" as const,
      comment: g.comment || "",
    }));

    return NextResponse.json(formatted);
  } catch (error) {
    console.error("Get grades error:", error);
    return NextResponse.json(
      { error: "Baholarni yuklashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const body = await req.json();
    const { studentId, lessonId: incomingLessonId, groupId, grade, comment, teacherId } = body;

    let finalTeacherId = teacherId;
    if (!finalTeacherId) {
      const teacherUser = await prisma.user.findFirst({
        where: { role: "TEACHER" },
      });
      finalTeacherId = teacherUser?.id;
    }

    if (!finalTeacherId) {
      return NextResponse.json(
        { error: "O'qituvchi topilmadi" },
        { status: 400 }
      );
    }

    let lessonId = incomingLessonId;
    if (!lessonId) {
      let group = null;
      if (groupId) {
        group = await prisma.group.findFirst({
          where: { OR: [{ id: groupId }, { name: groupId }] },
        });
      }
      if (!group && studentId) {
        const gs = await prisma.groupStudent.findFirst({
          where: { studentId, isActive: true },
          include: { group: true },
        });
        group = gs?.group;
      }
      if (!group) {
        group = await prisma.group.findFirst();
      }

      if (group) {
        let lesson = await prisma.lesson.findFirst({
          where: { groupId: group.id },
          orderBy: { date: "desc" },
        });
        if (!lesson) {
          lesson = await prisma.lesson.create({
            data: {
              groupId: group.id,
              teacherId: group.teacherId,
              date: new Date(),
              topic: "Dars bahosi",
            },
          });
        }
        lessonId = lesson.id;
      }
    }

    if (!lessonId || !studentId) {
      return NextResponse.json(
        { error: "O'quvchi va dars (yoki guruh) ko'rsatilishi shart" },
        { status: 400 }
      );
    }

    const created = await prisma.grade.create({
      data: {
        studentId,
        lessonId,
        teacherId: finalTeacherId,
        grade: Number(grade),
        comment: comment || null,
      },
      include: {
        student: { include: { user: true } },
        lesson: { include: { group: true } },
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Create grade error:", error);
    return NextResponse.json(
      { error: "Bahoni saqlashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
