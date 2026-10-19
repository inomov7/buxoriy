import { AccessToken } from "livekit-server-sdk";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const room = req.nextUrl.searchParams.get("room");
    const usernameParam = req.nextUrl.searchParams.get("username");

    if (!room) {
      return NextResponse.json({ error: "Xona nomi (room) ko'rsatilmadi" }, { status: 400 });
    }

    // Get user from session or query param
    const session = await getSession();
    const identity = session
      ? `${session.firstName} ${session.lastName}`
      : (usernameParam || `Mehmon-${Math.floor(100 + Math.random() * 900)}`);

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

    if (!apiKey || !apiSecret || !wsUrl) {
      return NextResponse.json(
        { error: "LiveKit sozlamalari (.env) to'liq emas" },
        { status: 500 }
      );
    }

    const at = new AccessToken(apiKey, apiSecret, {
      identity,
      name: identity,
      ttl: "4h",
    });

    at.addGrant({
      room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();

    return NextResponse.json({
      token,
      wsUrl,
      identity,
      room,
    });
  } catch (error) {
    console.error("LiveKit token xatosi:", error);
    return NextResponse.json(
      { error: "LiveKit tokenini yaratishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const room = body.room || req.nextUrl.searchParams.get("room");
    const usernameParam = body.username || req.nextUrl.searchParams.get("username");

    if (!room) {
      return NextResponse.json({ error: "Xona nomi (room) ko'rsatilmadi" }, { status: 400 });
    }

    const session = await getSession();
    const identity = session
      ? `${session.firstName} ${session.lastName}`
      : (usernameParam || `Mehmon-${Math.floor(100 + Math.random() * 900)}`);

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const wsUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;

    if (!apiKey || !apiSecret || !wsUrl) {
      return NextResponse.json(
        { error: "LiveKit sozlamalari (.env) to'liq emas" },
        { status: 500 }
      );
    }

    const at = new AccessToken(apiKey, apiSecret, {
      identity,
      name: identity,
      ttl: "4h",
    });

    at.addGrant({
      room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();

    return NextResponse.json({
      token,
      wsUrl,
      identity,
      room,
    });
  } catch (error) {
    console.error("LiveKit token xatosi:", error);
    return NextResponse.json(
      { error: "LiveKit tokenini yaratishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
