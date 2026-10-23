import { NextRequest, NextResponse } from "next/server";
import { getMobileParent } from "@/lib/mobile-auth";
import { childDetail } from "@/lib/parents";

/** Ota-ona: farzandning davomati, baholari va to‘lovlari. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const parent = await getMobileParent(req);
  if (!parent) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const { id } = await params;
  if (!parent.studentIds.includes(id)) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 403 });
  const detail = await childDetail(id);
  if (!detail) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  return NextResponse.json(detail);
}
