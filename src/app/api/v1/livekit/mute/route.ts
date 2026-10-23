import { NextRequest, NextResponse } from "next/server";
import { RoomServiceClient, DataPacket_Kind } from "livekit-server-sdk";
import { authorize, canAccessGroup, forbidden } from "@/lib/api-auth";
import { findActiveVideoRoom } from "@/lib/livekit";
import { currentCenterId, liveKitRoomName } from "@/lib/tenant";

export async function POST(req: NextRequest) {
  try {
    const { session, error } = await authorize(["OWNER", "TEACHER"]);
    if (error) return error;

    const body = await req.json();
    const { room, identity, muteAll } = body;

    if (!room) {
      return NextResponse.json({ error: "Xona nomi (room) ko'rsatilmadi" }, { status: 400 });
    }

    const activeRoom = await findActiveVideoRoom(room);
    if (!activeRoom || !(await canAccessGroup(session, activeRoom.groupId))) return forbidden();

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const wsUrl = process.env.LIVEKIT_URL || process.env.NEXT_PUBLIC_LIVEKIT_URL;

    if (!apiKey || !apiSecret || !wsUrl) {
      return NextResponse.json({ error: "LiveKit server sozlamalari topilmadi" }, { status: 500 });
    }

    const client = new RoomServiceClient(wsUrl, apiKey, apiSecret);
    // LiveKit'dagi haqiqiy xona nomi (markaz bo‘yicha ajratilgan)
    const lkRoom = liveKitRoomName(room, await currentCenterId());
    const teacherName = `${session.firstName} ${session.lastName}`;

    if (muteAll) {
      // Mute all participants except current teacher
      let mutedCount = 0;
      try {
        const participants = await client.listParticipants(lkRoom);
        for (const p of participants) {
          // Xodimlarni (o'qituvchi/admin) ovozsiz qilmaymiz
          if (p.identity.startsWith("staff-")) {
            continue;
          }
          for (const track of p.tracks) {
            // TrackType.AUDIO is 0
            if (track.type === 0 && !track.muted) {
              try {
                await client.mutePublishedTrack(lkRoom, p.identity, track.sid, true);
                mutedCount++;
              } catch (muteErr) {
                console.warn(`Failed to mute track for ${p.identity}:`, muteErr);
              }
            }
          }
        }
      } catch (listErr) {
        console.warn("Could not list or server-mute participants via SDK:", listErr);
      }

      // Broadcast MUTE_ALL DataPacket so clients update their local state immediately
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: "MUTE_ALL",
          by: teacherName,
          timestamp: Date.now(),
        })
      );

      try {
        await client.sendData(lkRoom, payload, DataPacket_Kind.RELIABLE);
      } catch (dataErr) {
        console.warn("Could not send data packet via SDK:", dataErr);
      }

      return NextResponse.json({
        success: true,
        message: "Barcha o'quvchilar ovozsiz qilindi",
        mutedCount,
      });
    }

    if (identity) {
      // Mute a specific participant
      try {
        const p = await client.getParticipant(lkRoom, identity);
        if (p) {
          for (const track of p.tracks) {
            if (track.type === 0 && !track.muted) {
              await client.mutePublishedTrack(lkRoom, identity, track.sid, true);
            }
          }
        }
      } catch (pErr) {
        console.warn(`Could not get/mute participant ${identity} via server:`, pErr);
      }

      // Broadcast MUTE_PARTICIPANT DataPacket
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: "MUTE_PARTICIPANT",
          targetIdentity: identity,
          by: teacherName,
          timestamp: Date.now(),
        })
      );

      try {
        await client.sendData(lkRoom, payload, DataPacket_Kind.RELIABLE);
      } catch (dataErr) {
        console.warn("Could not send data packet via SDK:", dataErr);
      }

      return NextResponse.json({
        success: true,
        message: `${identity} ovozsiz qilindi`,
        identity,
      });
    }

    return NextResponse.json(
      { error: "identity yoki muteAll parametri ko'rsatilishi shart" },
      { status: 400 }
    );
  } catch (error: any) {
    console.error("LiveKit mute API xatosi:", error);
    return NextResponse.json(
      { error: error?.message || "Ovozsiz qilishda xatolik yuz berdi" },
      { status: 500 }
    );
  }
}
