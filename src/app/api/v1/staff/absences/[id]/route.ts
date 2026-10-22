import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, forbidden } from "@/lib/api-auth";
import { staffGroupIds } from "@/lib/staff-access";

/** Ko'rildi deb belgilash. */
export async function PATCH(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER", "CALL_CENTER"]);
  if (error) return error;
  const notice = await prisma.absenceNotice.findUnique({ where: { id: (await params).id } });
  if (!notice) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  const groupIds = await staffGroupIds(session);
  if (groupIds && !groupIds.includes(notice.groupId)) return forbidden();
  await prisma.absenceNotice.update({ where: { id: notice.id }, data: { status: "SEEN", seenById: session.userId } });
  return NextResponse.json({ success: true });
}
