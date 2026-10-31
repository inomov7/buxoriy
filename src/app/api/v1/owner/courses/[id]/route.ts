import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

type Params = { params: Promise<{ id: string }> };

/** Kursni tahrirlash: { name?, description?, price?, subscriptionDays?, isActive? } */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const course = await prisma.course.findUnique({ where: { id }, select: { id: true, name: true, price: true, isActive: true } });
  if (!course) return NextResponse.json({ error: "Kurs topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: Prisma.CourseUpdateInput = {};
  if (typeof body.name === "string") {
    if (!body.name.trim()) return NextResponse.json({ error: "Kurs nomi bo‘sh bo‘lmasin" }, { status: 400 });
    data.name = body.name.trim().slice(0, 120);
  }
  if (typeof body.description === "string") data.description = body.description.trim().slice(0, 1000);
  if (body.price !== undefined) {
    const price = Math.round(Number(body.price));
    if (!Number.isFinite(price) || price <= 0 || price > 100_000_000) return NextResponse.json({ error: "Narx noto‘g‘ri" }, { status: 400 });
    data.price = price;
  }
  if (body.subscriptionDays !== undefined) {
    const days = Math.round(Number(body.subscriptionDays));
    if (!Number.isInteger(days) || days < 1 || days > 365) return NextResponse.json({ error: "Abonement 1–365 kun" }, { status: 400 });
    data.subscriptionDays = days;
  }
  if (typeof body.isActive === "boolean") data.isActive = body.isActive;
  const updated = await prisma.course.update({ where: { id }, data });
  await audit(session.userId, "COURSE_UPDATE", "Course", id, {
    oldValue: { name: course.name, price: course.price, isActive: course.isActive },
    newValue: { name: updated.name, price: updated.price, isActive: updated.isActive },
  });
  return NextResponse.json({ ok: true });
}
