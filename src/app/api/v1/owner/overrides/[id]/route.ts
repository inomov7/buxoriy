import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

/** O‘zgarishni bekor qilish — dars asl jadval bo‘yicha o‘tadi. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const row = await prisma.lessonOverride.findUnique({ where: { id }, select: { groupId: true, date: true } });
  if (!row) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  await prisma.lessonOverride.delete({ where: { id } });
  await audit(session.userId, "LESSON_OVERRIDE_DELETE", "Group", row.groupId, { oldValue: row });
  return NextResponse.json({ ok: true });
}
