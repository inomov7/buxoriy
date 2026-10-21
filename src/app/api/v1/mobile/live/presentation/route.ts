import { NextRequest, NextResponse } from "next/server";
import { getMobileStudent } from "@/lib/mobile-auth";
import { getPresentation, roomGroupId } from "@/lib/presentation";

/** O'quvchi ilovasi darsga qo'shilganda joriy taqdimot holatini oladi (keyin data xabarlari bilan yangilanadi). */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });

  const room = req.nextUrl.searchParams.get("room")?.trim();
  if (!room) return NextResponse.json({ error: "Xona ko'rsatilmadi" }, { status: 400 });

  const groupId = await roomGroupId(room);
  if (!groupId || !student.groupStudents.some((gs) => gs.groupId === groupId)) {
    return NextResponse.json({ error: "Bu xonaga kirish huquqingiz yo'q" }, { status: 403 });
  }

  const { state, serverNow } = await getPresentation(room);
  return NextResponse.json({ state, server_now: serverNow });
}
