import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { dailyPractice } from "@/lib/practice";

/** Kunlik mashq: takrorlanadigan so'z kartochkalari va xatolar ustida ishlash. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  return NextResponse.json(await dailyPractice(student.id));
}
