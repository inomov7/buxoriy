import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

export async function GET() {
  const { session, error } = await authorize(["TEACHER"]);
  if (error) return error;
  const teacher = await prisma.teacher.findUnique({
    where: { userId: session.userId },
    include: { user: { select: { firstName: true, lastName: true, phone: true } } },
  });
  if (!teacher) return NextResponse.json({ error: "Profil topilmadi" }, { status: 404 });
  return NextResponse.json({
    firstName: teacher.user.firstName,
    lastName: teacher.user.lastName,
    phone: teacher.user.phone,
    specialty: teacher.specialty ?? "",
    bio: teacher.bio ?? "",
  });
}

/** O'qituvchi o'z ismi, mutaxassisligi va bio'sini yangilaydi (telefon = login, o'zgarmaydi). */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["TEACHER"]);
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const firstName = typeof body.firstName === "string" ? body.firstName.trim().slice(0, 60) : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 60) : "";
  if (!firstName) return NextResponse.json({ error: "Ism kiritilishi shart" }, { status: 400 });

  const teacher = await prisma.teacher.findUnique({ where: { userId: session.userId } });
  if (!teacher) return NextResponse.json({ error: "Profil topilmadi" }, { status: 404 });

  await prisma.$transaction([
    prisma.user.update({ where: { id: session.userId }, data: { firstName, lastName } }),
    prisma.teacher.update({
      where: { id: teacher.id },
      data: {
        specialty: typeof body.specialty === "string" ? body.specialty.trim().slice(0, 120) : undefined,
        bio: typeof body.bio === "string" ? body.bio.trim().slice(0, 1000) : undefined,
      },
    }),
  ]);
  await audit(session.userId, "PROFILE_UPDATE", "Teacher", teacher.id, { newValue: { firstName, lastName } });
  return NextResponse.json({ success: true });
}
