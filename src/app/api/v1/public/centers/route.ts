import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";

/** Faol o‘quv markazlari ro‘yxati — ilovada ariza yuborishda markazni tanlash uchun. ?q= qidiruv. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim();
  const centers = await systemPrisma.center.findMany({
    where: {
      status: "ACTIVE",
      ...(q
        ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { code: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }] }
        : {}),
    },
    orderBy: { name: "asc" },
    take: 100,
    select: { id: true, name: true, code: true, city: true },
  });
  return NextResponse.json(centers);
}
