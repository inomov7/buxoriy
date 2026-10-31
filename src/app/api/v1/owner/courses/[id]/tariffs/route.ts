import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

type Params = { params: Promise<{ id: string }> };

/**
 * Kurs tariflarini saqlash (butun ro‘yxat): { tariffs: [{ id?, name, months, price, isActive }] }.
 * Ro‘yxatda yo‘q eski tarif o‘chiriladi; to‘lovlar tarixi o‘zgarmaydi (summa to‘lovda saqlangan).
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const course = await prisma.course.findUnique({ where: { id }, select: { id: true } });
  if (!course) return NextResponse.json({ error: "Kurs topilmadi" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.tariffs) || body.tariffs.length > 12) return NextResponse.json({ error: "Tariflar ro‘yxati noto‘g‘ri" }, { status: 400 });
  const rows: { id?: string; name: string; months: number; price: number; isActive: boolean }[] = [];
  for (const t of body.tariffs) {
    const name = typeof t?.name === "string" ? t.name.trim().slice(0, 60) : "";
    const months = Math.round(Number(t?.months));
    const price = Math.round(Number(t?.price));
    if (!name) return NextResponse.json({ error: "Har bir tarifga nom bering" }, { status: 400 });
    if (!Number.isInteger(months) || months < 1 || months > 12) return NextResponse.json({ error: `${name}: muddat 1–12 oy` }, { status: 400 });
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000_000) return NextResponse.json({ error: `${name}: narx noto‘g‘ri` }, { status: 400 });
    rows.push({ id: typeof t.id === "string" ? t.id : undefined, name, months, price, isActive: t.isActive !== false });
  }

  const existing = await prisma.courseTariff.findMany({ where: { courseId: id }, select: { id: true } });
  const keep = new Set(rows.map((r) => r.id).filter(Boolean));
  await prisma.$transaction([
    prisma.courseTariff.deleteMany({ where: { courseId: id, id: { in: existing.map((e) => e.id).filter((x) => !keep.has(x)) } } }),
    ...rows.map((r, i) =>
      r.id && existing.some((e) => e.id === r.id)
        ? prisma.courseTariff.update({ where: { id: r.id }, data: { name: r.name, months: r.months, price: r.price, isActive: r.isActive, sortOrder: i } })
        : prisma.courseTariff.create({ data: { courseId: id, name: r.name, months: r.months, price: r.price, isActive: r.isActive, sortOrder: i } })
    ),
  ]);
  await audit(session.userId, "COURSE_TARIFFS", "Course", id, { newValue: rows.map(({ name, months, price, isActive }) => ({ name, months, price, isActive })) });
  const tariffs = await prisma.courseTariff.findMany({ where: { courseId: id }, orderBy: { sortOrder: "asc" } });
  return NextResponse.json({ tariffs });
}
