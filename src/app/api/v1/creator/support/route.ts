import { NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";

/** Creator: barcha markazlarning yordam so‘rovlari (?status=OPEN|ANSWERED|CLOSED). */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  const status = req.nextUrl.searchParams.get("status");
  const tickets = await systemPrisma.supportTicket.findMany({
    where: status && ["OPEN", "ANSWERED", "CLOSED"].includes(status) ? { status: status as "OPEN" } : {},
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    take: 200,
    include: { messages: { orderBy: { createdAt: "desc" }, take: 1, select: { text: true, fromCreator: true, createdAt: true } } },
  });
  const centers = await systemPrisma.center.findMany({ where: { id: { in: [...new Set(tickets.map((t) => t.centerId))] } }, select: { id: true, name: true, code: true } });
  const center = new Map(centers.map((c) => [c.id, c]));
  return NextResponse.json({
    open: tickets.filter((t) => t.status === "OPEN").length,
    tickets: tickets.map(({ messages, ...t }) => ({ ...t, center: center.get(t.centerId) ?? null, last: messages[0] ?? null })),
  });
}
