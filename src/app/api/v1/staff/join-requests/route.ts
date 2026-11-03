import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { createJoinRequest, JoinRequestError, listJoinRequests } from "@/lib/join-requests";

/** Guruhga qo‘shish so‘rovlari: ustoz — o‘z guruhlari, operator — o‘zi yuborganlar, super admin — hammasi. ?status=PENDING */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER", "TEACHER"]);
  if (error) return error;
  // ?groups=1 — operator uchun tanlov ro‘yxati: faol guruhlar, ustozi va bo‘sh joyi
  if (req.nextUrl.searchParams.get("groups") === "1" && session.role !== "TEACHER") {
    const groups = await prisma.group.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        maxStudents: true,
        course: { select: { name: true } },
        teacher: { select: { user: { select: { firstName: true, lastName: true } } } },
        _count: { select: { students: { where: { isActive: true } } } },
      },
    });
    return NextResponse.json({
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        course: g.course.name,
        teacher: `${g.teacher.user.firstName} ${g.teacher.user.lastName}`.trim(),
        free: g.maxStudents - g._count.students,
      })),
    });
  }
  const requests = await listJoinRequests(session, req.nextUrl.searchParams.get("status") ?? undefined);
  return NextResponse.json({ requests, pending: requests.filter((r) => r.status === "PENDING").length });
}

/** Mavjud o‘quvchini guruhga qo‘shish so‘rovi: { groupId, studentId, note? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  if (typeof body.groupId !== "string" || typeof body.studentId !== "string") {
    return NextResponse.json({ error: "Guruh va o‘quvchini tanlang" }, { status: 400 });
  }
  try {
    const r = await createJoinRequest(session, body.groupId, body.studentId, typeof body.note === "string" ? body.note : null);
    return NextResponse.json({ ok: true, ...r }, { status: r.existing ? 200 : 201 });
  } catch (e) {
    if (e instanceof JoinRequestError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
