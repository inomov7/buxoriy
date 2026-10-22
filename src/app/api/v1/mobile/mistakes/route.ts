import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { studentMistakes } from "@/lib/practice";

/** Testlarda xato qilingan savollar — to'g'ri javobi bilan. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  return NextResponse.json(await studentMistakes(student.id, 100));
}
