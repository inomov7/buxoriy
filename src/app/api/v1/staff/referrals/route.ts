import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/** "Do'stni taklif qilish" ro'yxati. */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const items = await prisma.referral.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 300,
    include: { referrer: { select: { id: true, referralCode: true, user: { select: { firstName: true, lastName: true, phone: true } } } } },
  });
  // Taklif qilingan raqam o'quvchi bo'lib ro'yxatdan o'tganmi
  const enrolled = await prisma.user.findMany({
    where: { phone: { in: items.map((i) => i.phone) }, role: "STUDENT" },
    select: { phone: true },
  });
  const enrolledSet = new Set(enrolled.map((u) => u.phone));
  return NextResponse.json(
    items.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      status: r.status,
      leadId: r.leadId,
      isStudentNow: enrolledSet.has(r.phone),
      referrerId: r.referrer.id,
      referrerName: `${r.referrer.user.firstName} ${r.referrer.user.lastName}`,
      referrerPhone: r.referrer.user.phone,
      code: r.referrer.referralCode,
      rewardDays: r.rewardDays,
      createdAt: r.createdAt.toISOString(),
      rewardedAt: r.rewardedAt?.toISOString() ?? null,
    }))
  );
}
