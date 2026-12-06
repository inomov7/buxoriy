import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { LeadSource } from "@prisma/client";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { publicBaseUrl } from "@/lib/meta";

/**
 * Lid API manzillari (admin xohlagancha yaratadi): har biri — nom, manba, ixtiyoriy kurs va o‘z kaliti.
 * GET — ro‘yxat (manzil, holat, lidlar soni, oxirgi lid); POST { name, source, courseId? } — yangi manzil.
 */
const SOURCES = Object.values(LeadSource);

const urlFor = (req: NextRequest, token: string) => `${publicBaseUrl(req.nextUrl.origin)}/api/v1/leads/in/${token}`;

export async function GET(req: NextRequest) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const since = new Date(Date.now() - 7 * 86_400_000);
  const [keys, courses] = await Promise.all([
    prisma.leadApiKey.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.course.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const week = keys.length
    ? await prisma.leadAdInfo.groupBy({ by: ["apiKeyId"], where: { apiKeyId: { in: keys.map((k) => k.id) }, createdAt: { gte: since } }, _count: { _all: true } })
    : [];
  const weekMap = new Map(week.map((w) => [w.apiKeyId, w._count._all]));
  const courseName = new Map(courses.map((c) => [c.id, c.name]));
  return NextResponse.json({
    sources: SOURCES,
    courses,
    keys: keys.map((k) => ({
      id: k.id,
      name: k.name,
      source: k.source,
      courseId: k.courseId,
      courseName: k.courseId ? (courseName.get(k.courseId) ?? null) : null,
      isActive: k.isActive,
      secretSet: Boolean(k.secret),
      url: urlFor(req, k.token),
      qualityUrl: `${publicBaseUrl(req.nextUrl.origin)}/api/v1/leads/quality/${k.token}`,
      leadCount: k.leadCount,
      last7d: weekMap.get(k.id) ?? 0,
      lastLeadAt: k.lastLeadAt,
      createdAt: k.createdAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const b = (await req.json().catch(() => null)) as { name?: unknown; source?: unknown; courseId?: unknown } | null;
  const name = typeof b?.name === "string" ? b.name.trim().slice(0, 80) : "";
  if (name.length < 2) return NextResponse.json({ error: "Nom kamida 2 belgi" }, { status: 400 });
  const source = SOURCES.find((s) => s === b?.source) ?? "OTHER";
  const courseId = typeof b?.courseId === "string" && b.courseId ? b.courseId : null;
  // prisma markaz bo‘yicha cheklangan — boshqa markaz kursi topilmaydi
  if (courseId && !(await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } }))) {
    return NextResponse.json({ error: "Kurs topilmadi" }, { status: 400 });
  }
  if ((await prisma.leadApiKey.count()) >= 50) return NextResponse.json({ error: "Ko‘pi bilan 50 ta manzil" }, { status: 400 });
  const token = randomBytes(20).toString("hex");
  const key = await prisma.leadApiKey.create({ data: { name, source, courseId, token, createdById: session.userId } });
  await audit(session.userId, "LEAD_API_CREATE", "LeadApiKey", key.id, { newValue: { name, source, courseId } });
  return NextResponse.json({ ok: true, id: key.id, url: urlFor(req, token) }, { status: 201 });
}
