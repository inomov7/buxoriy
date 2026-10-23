import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getMobileAccount } from "@/lib/mobile-auth";

/** Push uchun qurilma tokenini saqlash (login'dan keyin ilova chaqiradi). */
export async function POST(req: NextRequest) {
  const account = await getMobileAccount(req);
  if (!account) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const platform = body.platform === "ios" || body.platform === "android" ? body.platform : "unknown";
  if (token.length < 20 || token.length > 4096) {
    return NextResponse.json({ error: "Token noto'g'ri" }, { status: 400 });
  }

  // Bir qurilma — bitta egasi: boshqa hisobdan kirilgan bo'lsa, token ko'chadi
  await prisma.deviceToken.upsert({
    where: { token },
    update: { userId: account.userId, platform },
    create: { token, platform, userId: account.userId },
  });
  return NextResponse.json({ success: true });
}

/** Chiqishda token o'chiriladi — push boshqa odamga bormasin. */
export async function DELETE(req: NextRequest) {
  const account = await getMobileAccount(req);
  if (!account) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (typeof body.token === "string") {
    await prisma.deviceToken.deleteMany({ where: { token: body.token, userId: account.userId } });
  }
  return NextResponse.json({ success: true });
}
