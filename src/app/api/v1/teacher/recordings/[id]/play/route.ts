import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize, canAccessGroup, forbidden } from "@/lib/api-auth";
import { recordingPlaybackUrl } from "@/lib/recording";

/** Yozuvni ochish: huquq tekshirilib, vaqtinchalik imzolangan havolaga yo'naltiriladi. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;
  const { id } = await params;

  const recording = await prisma.lessonRecording.findUnique({ where: { id } });
  if (!recording || recording.status !== "READY") {
    return NextResponse.json({ error: "Yozuv topilmadi yoki hali tayyor emas" }, { status: 404 });
  }
  if (!(await canAccessGroup(session, recording.groupId))) return forbidden();

  const url = recordingPlaybackUrl(recording.fileKey);
  if (!url) return NextResponse.json({ error: "Yozuvlar xotirasi sozlanmagan" }, { status: 503 });
  return NextResponse.redirect(url);
}
