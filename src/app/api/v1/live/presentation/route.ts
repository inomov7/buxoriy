import { NextRequest, NextResponse } from "next/server";
import { authorize, canAccessGroup, forbidden } from "@/lib/api-auth";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { findActiveVideoRoom } from "@/lib/livekit";
import { getPresentation, roomGroupId, sanitizeState, savePresentation } from "@/lib/presentation";

/**
 * Joriy taqdimot holati.
 * Xodim — o'z guruhi xonasi; mehmon (ulashilgan havola) — faqat efir davom etayotgan xona.
 */
export async function GET(req: NextRequest) {
  const room = req.nextUrl.searchParams.get("room")?.trim();
  if (!room) return NextResponse.json({ error: "Xona ko'rsatilmadi" }, { status: 400 });

  const session = await getSession();
  if (session && (session.role === "OWNER" || session.role === "TEACHER")) {
    const groupId = await roomGroupId(room);
    if (groupId && !(await canAccessGroup(session, groupId))) return forbidden();
  } else if (!(await findActiveVideoRoom(room))) {
    return NextResponse.json({ error: "Efir davom etmayapti" }, { status: 403 });
  }

  const data = await getPresentation(room);
  // Kutubxona faqat boshqaruvchiga kerak
  return NextResponse.json(session?.role === "OWNER" || session?.role === "TEACHER" ? data : { ...data, library: [] });
}

/** Ustoz taqdimotni ochadi, sahifani almashtiradi, videoni boshqaradi yoki yopadi (state: null). */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const room = typeof body.room === "string" ? body.room.trim() : "";
  if (!room) return NextResponse.json({ error: "Xona ko'rsatilmadi" }, { status: 400 });

  const groupId = await roomGroupId(room);
  if (!groupId) return NextResponse.json({ error: "Xona topilmadi" }, { status: 404 });
  if (!(await canAccessGroup(session, groupId))) return forbidden();

  const state = sanitizeState(body.state);
  if (typeof state === "string") return NextResponse.json({ error: state }, { status: 400 });

  const before = await getPresentation(room);
  const saved = await savePresentation(room, state, session.userId);
  // Faqat taqdimot ochilishi/yopilishi yoziladi — har sahifa almashinuvi emas
  if (before.state?.id !== state?.id) {
    await audit(session.userId, state ? "PRESENTATION_OPEN" : "PRESENTATION_CLOSE", "LivePresentation", room, {
      newValue: state ? { kind: state.kind, title: state.title } : null,
    });
  }
  return NextResponse.json(saved);
}
