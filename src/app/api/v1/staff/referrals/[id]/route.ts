import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { extendLatestSubscription } from "@/lib/rewards";
import { XP_RULES } from "@/lib/growth";

/** { action: "reward" | "reject", days? } — mukofot: abonement +N kun va 100 ball. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const r = await prisma.referral.findUnique({
    where: { id: (await params).id },
    include: { referrer: { select: { id: true, userId: true } } },
  });
  if (!r) return NextResponse.json({ error: "Topilmadi" }, { status: 404 });
  if (r.status === "REWARDED") return NextResponse.json({ error: "Mukofot allaqachon berilgan" }, { status: 409 });

  if (body.action === "reject") {
    await prisma.referral.update({ where: { id: r.id }, data: { status: "REJECTED" } });
    return NextResponse.json({ success: true });
  }
  if (body.action !== "reward") return NextResponse.json({ error: "Noma'lum amal" }, { status: 400 });

  const days = Math.min(60, Math.max(1, Math.round(Number(body.days) || 7)));
  const extendedTo = await extendLatestSubscription(r.referrer.id, days);
  await prisma.$transaction([
    prisma.referral.update({ where: { id: r.id }, data: { status: "REWARDED", rewardDays: days, rewardedAt: new Date() } }),
    prisma.xpEvent.upsert({
      where: { studentId_type_refId: { studentId: r.referrer.id, type: "REFERRAL", refId: r.id } },
      create: { studentId: r.referrer.id, type: "REFERRAL", refId: r.id, points: XP_RULES.referral, note: r.name },
      update: {},
    }),
  ]);
  await audit(session.userId, "REFERRAL_REWARD", "Referral", r.id, { newValue: { days, extendedTo } });
  void notifyUsers([r.referrer.userId], {
    type: "SUBSCRIPTION",
    title: "Do'stingiz o'qishga kirdi! 🎁",
    body: `${r.name} sizning taklifingiz bilan keldi. Sizga ${days} kun bepul dars va ${XP_RULES.referral} ball berildi.`,
    data: { screen: "referral" },
  }).catch(() => {});
  return NextResponse.json({ success: true, extendedTo });
}
