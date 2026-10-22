import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessGroup, forbidden, groupScope } from "@/lib/api-auth";
import { groupLeaderboard, monthRange, monthKey, startOfWeek } from "@/lib/growth";

/** Guruh reytingi: ?groupId=&period=week|month|all */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "TEACHER", "CALL_CENTER"]);
  if (error) return error;
  const groups = await prisma.group.findMany({
    where: groupScope(session),
    orderBy: { name: "asc" },
    select: { id: true, name: true, course: { select: { name: true } } },
  });
  const groupId = req.nextUrl.searchParams.get("groupId") || groups[0]?.id;
  if (!groupId) return NextResponse.json({ groups: [], rows: [] });
  if (!(await canAccessGroup(session, groupId)) && session.role === "TEACHER") return forbidden();
  const period = req.nextUrl.searchParams.get("period") ?? "week";
  const since =
    period === "month" ? monthRange(monthKey(new Date())).from : period === "all" ? new Date(0) : startOfWeek();
  const rows = await groupLeaderboard(groupId, since);
  return NextResponse.json({
    groups: groups.map((g) => ({ id: g.id, name: g.name, course: g.course.name })),
    groupId,
    period,
    rows,
  });
}
