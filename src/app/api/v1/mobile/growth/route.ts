import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { growthSummary } from "@/lib/growth";

/** O'sish markazi: ball, daraja, ketma-ket kunlar, nishonlar, maqsad va guruh reytingi. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const groupId = student.groupStudents[0]?.groupId ?? null;
  const summary = await growthSummary(student.id, groupId);
  return NextResponse.json({ ...summary, me: student.id });
}
