import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { teacherScores } from "@/lib/analytics";

/** Ustozlar samaradorligi reytingi: ?days=30|90|180 (standart 90). */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const days = [30, 90, 180].includes(Number(req.nextUrl.searchParams.get("days"))) ? Number(req.nextUrl.searchParams.get("days")) : 90;
  return NextResponse.json({ days, teachers: await teacherScores(days) });
}
