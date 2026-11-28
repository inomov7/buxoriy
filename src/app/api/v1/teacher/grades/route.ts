import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { canAccessGroup, forbidden, groupScope } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !["OWNER", "TEACHER"].includes(session.role)) {
      return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
    }
    const grades = await prisma.grade.findMany({
      where: { lesson: { group: groupScope(session) } },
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
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { studentId, lessonId: incomingLessonId, groupId, grade, comment } = body;

    // Bahoni qo'ygan foydalanuvchi — har doim sessiyadan (body'dan emas)
    const finalTeacherId = session.userId;

    const gradeValue = Number(grade);
    if (!Number.isInteger(gradeValue) || gradeValue < 0 || gradeValue > 100) {
      return NextResponse.json({ error: "Baho noto'g'ri" }, { status: 400 });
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

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { groupId: true },
    });
    if (!lesson || !(await canAccessGroup(session, lesson.groupId))) return forbidden();
    const membership = await prisma.groupStudent.findFirst({
      where: { groupId: lesson.groupId, studentId },
      select: { id: true },
    });
    if (!membership) {
      return NextResponse.json({ error: "O'quvchi bu guruhda emas" }, { status: 400 });
    }

    const created = await prisma.grade.create({
      data: {
        studentId,
        lessonId,
        teacherId: finalTeacherId,
        grade: gradeValue,
        comment: comment || null,
      },
      include: {
        student: { include: { user: true } },
        lesson: { include: { group: true } },
      },
    });

    void notifyUsers([created.student.userId], {
      type: "GRADE",
      title: "Yangi baho",
      body: `${created.lesson.group.name}: ${gradeValue} ball${comment ? ` — ${comment}` : ""}`,
      data: { screen: "grades" },
    }).catch((e) => console.error("Grade notify error:", e));

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Create grade error:", error);
    return NextResponse.json(
      { error: "Bahoni saqlashda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
