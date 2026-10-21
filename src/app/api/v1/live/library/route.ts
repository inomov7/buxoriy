import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { readLiveCache, roomGroupId } from "@/lib/presentation";

/**
 * Jonli darsda ochish mumkin bo'lgan kutubxona materiallari.
 * Shu xona guruhining kursi materiallari birinchi turadi.
 */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER", "TEACHER"]);
  if (error) return error;

  const room = req.nextUrl.searchParams.get("room")?.trim();
  const groupId = room ? await roomGroupId(room) : null;
  const group = groupId ? await prisma.group.findUnique({ where: { id: groupId }, select: { courseId: true } }) : null;

  const files = await prisma.libraryFile.findMany({
    where: { type: { in: ["PDF", "BOOK", "MATERIAL", "TEST", "VIDEO", "IMAGE"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, type: true, url: true, courseId: true, liveCache: true, course: { select: { name: true } } },
  });

  const items = files.map((f) => {
    const cache = readLiveCache(f.liveCache);
    return {
      id: f.id,
      title: f.title,
      type: f.type,
      course: f.course.name,
      ownCourse: f.courseId === group?.courseId,
      // Havola turi: video yoki hujjat (PDF)
      kind: f.type === "VIDEO" || /\.(mp4|webm)(\?|$)/i.test(f.url) ? "video" : f.type === "IMAGE" ? "image" : "pdf",
      ready: Boolean(cache.pages?.length || cache.video),
      pages: cache.pages ?? [],
      video: cache.video ?? null,
    };
  });
  items.sort((a, b) => Number(b.ownCourse) - Number(a.ownCourse));
  return NextResponse.json(items);
}
