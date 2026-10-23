import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { normalizeUzPhone } from "@/lib/creator";

/** Markazga qo‘shimcha Super admin: { firstName, lastName, phone, password } */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const center = await systemPrisma.center.findUnique({ where: { id: (await params).id } });
  if (!center) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const phone = normalizeUzPhone(body.phone);
  const firstName = typeof body.firstName === "string" ? body.firstName.trim().slice(0, 60) : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 60) : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!firstName || !phone) return NextResponse.json({ error: "Ism va telefon raqamini kiriting" }, { status: 400 });
  if (password.length < 6) return NextResponse.json({ error: "Parol kamida 6 belgidan iborat bo‘lsin" }, { status: 400 });
  const taken = await systemPrisma.user.findFirst({ where: { centerId: center.id, phone }, select: { id: true } });
  if (taken) return NextResponse.json({ error: "Bu raqam shu markazda allaqachon ro‘yxatda" }, { status: 409 });
  const user = await systemPrisma.user.create({
    data: { centerId: center.id, phone, firstName, lastName, password: await hashPassword(password), role: "OWNER" },
    select: { id: true, firstName: true, lastName: true, phone: true },
  });
  await audit(session.userId, "CENTER_ADMIN_CREATE", "User", user.id, { newValue: { centerId: center.id, phone } });
  return NextResponse.json(user, { status: 201 });
}
