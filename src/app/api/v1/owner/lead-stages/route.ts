import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { isStageBase, isStageColor } from "@/lib/lead-stages";

export { GET } from "@/app/api/v1/call-center/lead-stages/route";

/** Yangi bosqich: { name, afterStatus, color? } — faqat super admin. */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 40) : "";
  if (name.length < 2) return NextResponse.json({ error: "Bosqich nomini kiriting (kamida 2 belgi)" }, { status: 400 });
  if (!isStageBase(body.afterStatus)) return NextResponse.json({ error: "Qaysi bosqichdan keyin turishini tanlang" }, { status: 400 });
  const color = isStageColor(body.color) ? body.color : "slate";
  if ((await prisma.leadStage.count()) >= 30) return NextResponse.json({ error: "Ko‘pi bilan 30 ta bosqich" }, { status: 400 });
  if (await prisma.leadStage.findFirst({ where: { name: { equals: name, mode: "insensitive" } } })) {
    return NextResponse.json({ error: "Bunday nomli bosqich bor" }, { status: 409 });
  }
  const last = await prisma.leadStage.findFirst({ where: { afterStatus: body.afterStatus }, orderBy: { order: "desc" }, select: { order: true } });
  const stage = await prisma.leadStage.create({ data: { name, color, afterStatus: body.afterStatus, order: (last?.order ?? -1) + 1 } });
  await audit(session.userId, "LEAD_STAGE_CREATE", "LeadStage", stage.id, { newValue: { name, afterStatus: stage.afterStatus } });
  return NextResponse.json({ stage }, { status: 201 });
}
