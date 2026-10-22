import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileStudent } from "@/lib/mobile-auth";
import { cleanNote } from "@/lib/notes";

type Params = { params: Promise<{ id: string }> };

async function own(req: NextRequest, id: string) {
  const student = await getMobileStudent(req);
  if (!student) return { error: NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 }) };
  const note = await prisma.lessonNote.findFirst({ where: { id, studentId: student.id } });
  if (!note) return { error: NextResponse.json({ error: "Konspekt topilmadi" }, { status: 404 }) };
  return { note };
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { note, error } = await own(req, (await params).id);
  if (error) return error;
  const data = cleanNote(await req.json().catch(() => ({})));
  const updated = await prisma.lessonNote.update({
    where: { id: note.id },
    data: { title: data.title || note.title, content: data.content, lessonDate: data.lessonDate ?? note.lessonDate },
  });
  return NextResponse.json(updated);
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { note, error } = await own(req, (await params).id);
  if (error) return error;
  await prisma.lessonNote.delete({ where: { id: note.id } });
  return NextResponse.json({ success: true });
}
