import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, groupScope } from "@/lib/api-auth";
import { isRecordingEnabled, syncPendingRecordings } from "@/lib/recording";

/** Ustoz (OWNER — barcha) guruhlaridagi jonli dars yozuvlari. */
export async function GET() {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  try {
    await syncPendingRecordings();
    const recordings = await prisma.lessonRecording.findMany({
      where: { group: groupScope(session) },
      include: { group: { include: { course: true } } },
      orderBy: { startedAt: "desc" },
      take: 100,
    });
    return NextResponse.json({
      enabled: isRecordingEnabled(),
      recordings: recordings.map((r) => ({
        id: r.id,
        videoRoomId: r.videoRoomId,
        groupName: r.group.name,
        courseName: r.group.course?.name ?? null,
        status: r.status,
        startedAt: r.startedAt.toISOString(),
        duration: r.duration,
        size: r.size != null ? Number(r.size) : null,
        error: r.error,
      })),
    });
  } catch (e) {
    console.error("Teacher recordings GET error:", e);
    return NextResponse.json({ error: "Dars yozuvlarini yuklashda xatolik" }, { status: 500 });
  }
}
