import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { authorize, canAccessGroup, forbidden, groupScope } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;
    const { searchParams } = new URL(req.url);
    const filterGroupId = searchParams.get("groupId");

    const homeworks = await prisma.homework.findMany({
      where: {
        ...(filterGroupId ? { groupId: filterGroupId } : {}),
        group: groupScope(session),
      },
      orderBy: { createdAt: "desc" },
      include: {
        group: {
          include: {
            students: { where: { isActive: true } },
          },
        },
        submissions: true,
      },
    });

    const now = new Date();
    const result = homeworks.map((h) => {
      const isQuiz = Boolean(h.quizData && Array.isArray(h.quizData) && h.quizData.length > 0);
      const questionsCount = isQuiz ? (h.quizData as any[]).length : 0;

      return {
        id: h.id,
        title: h.title,
        groupName: h.group.name,
        groupId: h.groupId,
        deadline: h.dueDate.toLocaleDateString("uz-UZ", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        submittedCount: h.submissions.length,
        totalCount: Math.max(h.group.students.length, 1),
        description: h.description || "",
        status: h.dueDate > now ? "ACTIVE" : "EXPIRED",
        isQuiz,
        questionsCount,
        quizData: h.quizData,
      };
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Homework GET error:", error);
    return NextResponse.json({ error: "Vazifalarni yuklashda xatolik" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Noto‘g‘ri so‘rov" }, { status: 400 });
    }
    const { title, groupId, deadline, description, type, quizQuestions } = body;

    if (!title || !groupId) {
      return NextResponse.json({ error: "Mavzu va guruh kiritilishi shart" }, { status: 400 });
    }

    const isQuiz = type === "QUIZ" && Array.isArray(quizQuestions) && quizQuestions.length > 0;

    if (!(await canAccessGroup(session, groupId))) return forbidden();

    // Vazifa guruh o'qituvchisi nomidan yaratiladi (OWNER yaratganda ham)
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      include: { teacher: { include: { user: true } } },
    });
    const teacher = group?.teacher;

    if (!teacher) {
      return NextResponse.json({ error: "O'qituvchi topilmadi" }, { status: 404 });
    }

    const dueDate = deadline ? new Date(deadline) : new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

    const created = await prisma.homework.create({
      data: {
        title,
        groupId,
        teacherId: teacher.id,
        dueDate,
        description,
        quizData: isQuiz ? quizQuestions : undefined,
      },
      include: {
        group: {
          include: {
            students: {
              where: { isActive: true },
              include: {
                student: {
                  include: { user: true },
                },
              },
            },
          },
        },
        submissions: true,
      },
    });

    const formattedDeadline = created.dueDate.toLocaleDateString("uz-UZ", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    // 1. Post to Group Chat Room
    try {
      let chatRoom = await prisma.chatRoom.findUnique({
        where: { groupId },
      });

      if (!chatRoom) {
        chatRoom = await prisma.chatRoom.create({
          data: { groupId },
        });
      }

      const chatMessageContent = isQuiz
        ? [
            `⚡ Yangi Test / Quiz topshirig'i berildi!`,
            `📌 Mavzu: ${title}`,
            `🎯 Savollar soni: ${quizQuestions.length} ta test savoli`,
            description ? `📝 Tavsif: ${description}` : null,
            `⏰ Topshirish muddati: ${formattedDeadline}`,
          ]
            .filter(Boolean)
            .join("\n")
        : [
            `📚 Yangi uyga vazifa berildi!`,
            `📌 Mavzu: ${title}`,
            description ? `📝 Topshiriq: ${description}` : null,
            `⏰ Topshirish muddati: ${formattedDeadline}`,
          ]
            .filter(Boolean)
            .join("\n");

      await prisma.message.create({
        data: {
          chatRoomId: chatRoom.id,
          senderId: teacher.userId,
          content: chatMessageContent,
        },
      });
    } catch (chatError) {
      console.error("Error posting homework to chat:", chatError);
    }

    // 2. Send Notification to all active students in the group
    try {
      const studentUsers = created.group.students
        .map((gs) => gs.student?.user)
        .filter(Boolean);

      if (studentUsers.length > 0) {
        await notifyUsers(
          studentUsers.map((u) => u!.id),
          {
            type: "HOMEWORK",
            title: isQuiz ? "Yangi test topshirig'i" : "Yangi uyga vazifa",
            body: isQuiz
              ? `"${created.group.name}" guruhida yangi test: ${title} (${quizQuestions.length} ta savol). Muddat: ${formattedDeadline}`
              : `"${created.group.name}" guruhida yangi vazifa: ${title}. Muddat: ${formattedDeadline}`,
            data: { screen: "quiz", homeworkId: created.id, groupId: created.groupId },
          }
        );
      }
    } catch (notifError) {
      console.error("Error creating notifications for homework:", notifError);
    }

    return NextResponse.json({
      id: created.id,
      title: created.title,
      groupName: created.group.name,
      groupId: created.groupId,
      deadline: formattedDeadline,
      submittedCount: 0,
      totalCount: Math.max(created.group.students.length, 1),
      description: created.description || "",
      status: "ACTIVE",
      isQuiz,
      questionsCount: isQuiz ? quizQuestions.length : 0,
      quizData: created.quizData,
    });
  } catch (error: any) {
    console.error("Homework POST error:", error);
    return NextResponse.json({ error: error?.message || "Vazifa yaratishda xatolik" }, { status: 500 });
  }
}
