import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessGroup, forbidden } from "@/lib/api-auth";
import { liveGuestKey } from "@/lib/live-guest";

/** Ustoz efirdagi xonasi uchun mehmon havolasi kalitini oladi: ?room=<xona> */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const room = req.nextUrl.searchParams.get("room")?.trim();
  if (!room) return NextResponse.json({ error: "Xona ko‘rsatilmadi" }, { status: 400 });
  // prisma markaz bilan cheklangan — boshqa markaz efiri topilmaydi
  const active = await prisma.videoRoom.findFirst({ where: { livekitRoom: room, endedAt: null }, orderBy: { startedAt: "desc" }, select: { id: true, groupId: true } });
  if (!active) return NextResponse.json({ error: "Efir hali boshlanmagan — avval efirni boshlang" }, { status: 409 });
  if (!(await canAccessGroup(session, active.groupId))) return forbidden();
  return NextResponse.json({ key: liveGuestKey(active.id) });
}
