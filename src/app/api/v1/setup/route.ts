import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { normalizeUzPhone } from "@/lib/creator";
import { passwordProblem } from "@/lib/passwords";
import { checkLimit, clientIp, hit } from "@/lib/rate-limit";

/**
 * Birinchi ishga tushirish: bazada birorta ham foydalanuvchi bo‘lmasa — asosiy markaz va uning super admini
 * (OWNER) shu yerda yaratiladi. Kamida bitta foydalanuvchi paydo bo‘lishi bilan butunlay yopiladi (403).
 * Bir vaqtda ikki so‘rov kelsa — advisory lock: faqat birinchisi o‘tadi.
 */
const CENTER_ID = "default";

export async function GET() {
  const users = await systemPrisma.user.count();
  return NextResponse.json({ needed: users === 0 }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const key = `setup:${clientIp(req)}`;
  if (checkLimit(key, 10).blocked) return NextResponse.json({ error: "Juda ko‘p urinish — keyinroq qayta urining" }, { status: 429 });
  hit(key, 15 * 60_000);

  const body = await req.json().catch(() => ({}));
  const centerName = typeof body.centerName === "string" ? body.centerName.trim().slice(0, 120) : "";
  const firstName = typeof body.firstName === "string" ? body.firstName.trim().slice(0, 60) : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 60) : "";
  const phone = normalizeUzPhone(body.phone);
  const password = typeof body.password === "string" ? body.password : "";

  if (centerName.length < 2) return NextResponse.json({ error: "Markaz nomini kiriting" }, { status: 400 });
  if (!firstName) return NextResponse.json({ error: "Ismingizni kiriting" }, { status: 400 });
  if (!phone) return NextResponse.json({ error: "Telefon raqamini to‘g‘ri kiriting (masalan, 90 123 45 67)" }, { status: 400 });
  const weak = passwordProblem(password);
  if (weak) return NextResponse.json({ error: weak }, { status: 400 });
  const hashed = await hashPassword(password);

  const created = await systemPrisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724001)`;
    if ((await tx.user.count()) > 0) return false;
    await tx.center.upsert({
      where: { id: CENTER_ID },
      update: { name: centerName },
      create: { id: CENTER_ID, name: centerName, code: "MAIN", plan: "PREMIUM", maxStudents: 100000, monthlyPrice: 0 },
    });
    await tx.centerSettings.upsert({
      where: { centerId: CENTER_ID },
      update: { centerName },
      create: { centerId: CENTER_ID, centerName, phone },
    });
    await tx.user.create({
      data: { centerId: CENTER_ID, phone, password: hashed, firstName, lastName, role: "OWNER", isActive: true },
    });
    return true;
  });
  if (!created) return NextResponse.json({ error: "Tizim allaqachon sozlangan — Kirish sahifasidan kiring" }, { status: 403 });
  return NextResponse.json({ ok: true, phone }, { status: 201 });
}
