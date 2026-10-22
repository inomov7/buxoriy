import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { staffGroupIds } from "@/lib/staff-access";

/** "Darsga kela olmayman" xabarlari (ustoz — o'z guruhlari). ?status=NEW */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "TEACHER", "CALL_CENTER"]);
  if (error) return error;
  const groupIds = await staffGroupIds(session);
  const status = req.nextUrl.searchParams.get("status");
  const items = await prisma.absenceNotice.findMany({
    where: {
      ...(groupIds ? { groupId: { in: groupIds } } : {}),
      ...(status === "NEW" ? { status: "NEW" } : {}),
    },
    orderBy: [{ status: "asc" }, { date: "desc" }],
    take: 200,
    include: { student: { select: { id: true, user: { select: { firstName: true, lastName: true, phone: true } } } } },
  });
  const groups = await prisma.group.findMany({
    where: { id: { in: [...new Set(items.map((i) => i.groupId))] } },
    select: { id: true, name: true },
  });
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  return NextResponse.json(
    items.map((i) => ({
      id: i.id,
      studentId: i.student.id,
      studentName: `${i.student.user.firstName} ${i.student.user.lastName}`,
      phone: i.student.user.phone,
      groupName: groupName.get(i.groupId) ?? "",
      date: i.date.toISOString(),
      reason: i.reason,
      status: i.status,
      createdAt: i.createdAt.toISOString(),
    }))
  );
}
