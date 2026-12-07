import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/** Markazning maxsus lid bosqichlari (kanban ustunlari uchun) — operator va admin o‘qiydi. */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const stages = await prisma.leadStage.findMany({
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, color: true, afterStatus: true, order: true, _count: { select: { leads: true } } },
  });
  return NextResponse.json({
    stages: stages.map(({ _count, ...s }) => ({ ...s, leadCount: _count.leads })),
  });
}
