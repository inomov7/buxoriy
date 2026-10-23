import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";

/** Filiallar ro‘yxati (guruhlari bilan). OPERATOR ham ko‘radi (o‘quvchini yozishda). */
export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  const branches = await prisma.branch.findMany({
    orderBy: { createdAt: "asc" },
    include: { groups: { select: { id: true, name: true, status: true } } },
  });
  return NextResponse.json(branches);
}

/** { name, address?, phone? } */
export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
  if (name.length < 2) return NextResponse.json({ error: "Filial nomini kiriting" }, { status: 400 });
  const branch = await prisma.branch.create({
    data: {
      name,
      address: typeof body.address === "string" ? body.address.trim().slice(0, 200) : "",
      phone: typeof body.phone === "string" ? body.phone.trim().slice(0, 30) : "",
    },
  });
  await audit(session.userId, "BRANCH_CREATE", "Branch", branch.id, { newValue: { name } });
  return NextResponse.json(branch, { status: 201 });
}
