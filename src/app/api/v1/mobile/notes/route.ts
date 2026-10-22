import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { cleanNote } from "@/lib/notes";

/** Shaxsiy konspektlar — faqat o'quvchining o'zi ko'radi. */
export async function GET(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const q = req.nextUrl.searchParams.get("q")?.trim();
  const notes = await prisma.lessonNote.findMany({
    where: {
      studentId: student.id,
      ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { content: { contains: q, mode: "insensitive" } }] } : {}),
    },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json(notes);
}

export async function POST(req: NextRequest) {
  const student = await getMobileStudent(req);
  if (!student) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const data = cleanNote(await req.json().catch(() => ({})));
  if (!data.title && !data.content) return NextResponse.json({ error: "Konspekt bo'sh" }, { status: 400 });
  const note = await prisma.lessonNote.create({
    data: {
      studentId: student.id,
      groupId: student.groupStudents[0]?.groupId ?? null,
      title: data.title || data.content.split("\n")[0].slice(0, 60),
      content: data.content,
      lessonDate: data.lessonDate,
    },
  });
  return NextResponse.json(note, { status: 201 });
}
