import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma, systemPrisma } from "@/lib/db";
import { liveGuestKeyValid } from "@/lib/live-guest";
import { canAccessGroup } from "@/lib/api-auth";
import {
  createLivekitToken,
  findActiveVideoRoom,
  getLivekitConfig,
  sanitizeDisplayName,
} from "@/lib/livekit";

/**
 * Xodimlar (OWNER / TEACHER) — o'z guruhi xonasiga istalgan vaqtda.
 * Mehmon (ulashilgan /student/live havolasi) — faqat hozir efirda bo'lgan xonaga va faqat
 * ustoz bergan kalit (`key`) bilan: xona nomini bilish yetarli emas.
 */
async function handle(room: string | null, username: string | null, key: string | null) {
  try {
    if (!room) {
      return NextResponse.json({ error: "Xona nomi (room) ko'rsatilmadi" }, { status: 400 });
    }

    const config = getLivekitConfig();
    if (!config) {
      return NextResponse.json({ error: "LiveKit sozlamalari (.env) to'liq emas" }, { status: 500 });
    }

    const session = await getSession();
    let identity: string;
    let name: string;
    let isStaff = false;

    if (session && (session.role === "OWNER" || session.role === "TEACHER")) {
      // LiveKit xona nomlari umumiy — boshqa markazning efirdagi xonasiga token berilmaydi
      const foreign = await systemPrisma.videoRoom.findFirst({
        where: { livekitRoom: room, endedAt: null, NOT: { centerId: session.centerId ?? undefined } },
        select: { id: true },
      });
      if (foreign) return NextResponse.json({ error: "Bu xonaga kirish huquqingiz yo'q" }, { status: 403 });
      if (session.role === "TEACHER") {
        const group = await prisma.group.findFirst({
          where: { OR: [{ name: room }, { id: room }] },
          select: { id: true },
        });
        const activeRoom = group ? null : await findActiveVideoRoom(room);
        const groupId = group?.id ?? activeRoom?.groupId;
        // Guruhga bog'lanmagan yangi (custom) xona — efirni o'zi boshlaydi
        if (groupId && !(await canAccessGroup(session, groupId))) {
          return NextResponse.json({ error: "Bu xonaga kirish huquqingiz yo'q" }, { status: 403 });
        }
      }
      identity = `staff-${session.userId}`;
      isStaff = true;
      name = `${session.firstName} ${session.lastName}`;
    } else {
      const activeRoom = await findActiveVideoRoom(room);
      if (!activeRoom) {
        return NextResponse.json({ error: "Ustoz hali efirni boshlamadi" }, { status: 403 });
      }
      if (!liveGuestKeyValid(activeRoom.id, key)) {
        return NextResponse.json({ error: "Havola noto‘g‘ri yoki eskirgan — ustozdan yangi havola so‘rang" }, { status: 403 });
      }
      identity = `guest-${crypto.randomUUID()}`;
      name = sanitizeDisplayName(username, `Mehmon-${Math.floor(100 + Math.random() * 900)}`);
    }

    const token = await createLivekitToken({ identity, name, room, isStaff });
    return NextResponse.json({ token, wsUrl: config.wsUrl, identity, room });
  } catch (error) {
    console.error("LiveKit token xatosi:", error);
    return NextResponse.json(
      { error: "LiveKit tokenini yaratishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  return handle(params.get("room"), params.get("username"), params.get("key"));
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const params = req.nextUrl.searchParams;
  return handle(body.room || params.get("room"), body.username || params.get("username"), body.key || params.get("key"));
}
