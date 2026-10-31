import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { normalizeUzPhone } from "@/lib/creator";

/** Kutish ro‘yxati va guruhlardagi bo‘sh joylar. */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const [entries, groups, courses] = await Promise.all([
    prisma.waitlistEntry.findMany({ where: { status: { in: ["WAITING", "NOTIFIED"] } }, orderBy: { createdAt: "asc" } }),
    prisma.group.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, name: true, courseId: true, maxStudents: true, _count: { select: { students: { where: { isActive: true } } } } },
      orderBy: { name: "asc" },
    }),
    prisma.course.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const courseName = new Map(courses.map((c) => [c.id, c.name]));
  return NextResponse.json({
    courses,
    groups: groups.map((g) => ({ id: g.id, name: g.name, courseId: g.courseId, capacity: g.maxStudents, students: g._count.students, free: Math.max(0, g.maxStudents - g._count.students) })),
    entries: entries.map((e) => ({
      ...e,
      groupName: e.groupId ? groupName.get(e.groupId) ?? null : null,
      courseName: e.courseId ? courseName.get(e.courseId) ?? null : null,
    })),
  });
}

/** Navbatga qo‘shish: { name, phone, courseId?, groupId?, leadId?, note? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  const phone = normalizeUzPhone(body.phone);
  if (!name) return NextResponse.json({ error: "Ismni kiriting" }, { status: 400 });
  if (!phone) return NextResponse.json({ error: "Telefon raqami noto‘g‘ri" }, { status: 400 });
  let courseId = typeof body.courseId === "string" && body.courseId ? body.courseId : null;
  const groupId = typeof body.groupId === "string" && body.groupId ? body.groupId : null;
  if (groupId) {
    const g = await prisma.group.findUnique({ where: { id: groupId }, select: { courseId: true } });
    if (!g) return NextResponse.json({ error: "Guruh topilmadi" }, { status: 404 });
    courseId = g.courseId;
  }
  if (!courseId) return NextResponse.json({ error: "Kurs yoki guruhni tanlang" }, { status: 400 });
  const dup = await prisma.waitlistEntry.findFirst({ where: { phone, courseId, status: { in: ["WAITING", "NOTIFIED"] } }, select: { id: true } });
  if (dup) return NextResponse.json({ error: "Bu raqam shu kurs navbatida allaqachon bor" }, { status: 409 });
  const entry = await prisma.waitlistEntry.create({
    data: { name, phone, courseId, groupId, leadId: typeof body.leadId === "string" ? body.leadId : null, note: typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null },
  });
  await audit(session.userId, "WAITLIST_ADD", "WaitlistEntry", entry.id, { newValue: { name, phone, courseId, groupId } });
  return NextResponse.json({ id: entry.id }, { status: 201 });
}
