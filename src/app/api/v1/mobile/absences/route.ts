import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { notifyUsers } from "@/lib/notify";

/** "Darsga kela olmayman" — o'quvchi yuborgan xabarlar. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const items = await prisma.absenceNotice.findMany({
    where: { studentId: student.id },
    orderBy: { date: "desc" },
    take: 30,
  });
  return NextResponse.json(items);
}

/** { date (ISO), reason } — ustozga darhol bildirishnoma boradi. */
export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  const date = typeof body.date === "string" ? new Date(body.date) : null;
  const membership = student.groupStudents.find((g) => g.groupId === body.groupId) ?? student.groupStudents[0];
  if (!membership) return NextResponse.json({ error: "Guruh topilmadi" }, { status: 400 });
  if (!date || Number.isNaN(date.getTime())) return NextResponse.json({ error: "Sana noto'g'ri" }, { status: 400 });
  if (reason.length < 3) return NextResponse.json({ error: "Sababini yozing" }, { status: 400 });
  const ageMs = Date.now() - date.getTime();
  if (ageMs > 2 * 86_400_000 || -ageMs > 60 * 86_400_000) {
    return NextResponse.json({ error: "Sana bugundan 60 kun ichida bo'lishi kerak" }, { status: 400 });
  }

  const notice = await prisma.absenceNotice.create({
    data: { studentId: student.id, groupId: membership.groupId, date, reason },
  });

  const teacherUserId = membership.group.teacher?.userId;
  if (teacherUserId) {
    const day = date.toLocaleDateString("uz-UZ", { day: "2-digit", month: "2-digit" });
    void notifyUsers([teacherUserId], {
      type: "ATTENDANCE",
      title: `${student.user.firstName} ${student.user.lastName} darsga kela olmaydi`,
      body: `${membership.group.name} · ${day}: ${reason}`,
      data: { screen: "absences", id: notice.id },
    }).catch(() => {});
  }
  return NextResponse.json(notice, { status: 201 });
}
