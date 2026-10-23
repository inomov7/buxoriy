import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { getCenterSettings } from "@/lib/center";
import { getSessionPolicy, invalidateSessionPolicy } from "@/lib/sessions";

export async function GET() {
  const { error } = await authorize(["OWNER", "CALL_CENTER"]);
  if (error) return error;
  return NextResponse.json(await getSessionPolicy());
}

const LIMIT_FIELDS = ["maxSessionsOwner", "maxSessionsTeacher", "maxSessionsOperator", "maxSessionsStudent"] as const;

/** Sessiya siyosati — faqat direktor. */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;

  const body = await req.json().catch(() => ({}));
  const data: Record<string, number | string> = {};
  for (const f of LIMIT_FIELDS) {
    if (body[f] === undefined) continue;
    const n = Number(body[f]);
    if (!Number.isInteger(n) || n < 0 || n > 20) {
      return NextResponse.json({ error: "Chegara 0–20 oralig'ida bo'lishi kerak (0 — cheklanmagan)" }, { status: 400 });
    }
    data[f] = n;
  }
  if (body.sessionLimitMode !== undefined) {
    if (body.sessionLimitMode !== "REPLACE_OLDEST" && body.sessionLimitMode !== "BLOCK_NEW") {
      return NextResponse.json({ error: "Noto'g'ri rejim" }, { status: 400 });
    }
    data.sessionLimitMode = body.sessionLimitMode;
  }
  if (body.sessionIdleDays !== undefined) {
    const n = Number(body.sessionIdleDays);
    if (!Number.isInteger(n) || n < 0 || n > 90) {
      return NextResponse.json({ error: "Faolsizlik muddati 0–90 kun bo'lishi kerak" }, { status: 400 });
    }
    data.sessionIdleDays = n;
  }

  const before = await getCenterSettings();
  await prisma.centerSettings.update({ where: { id: before.id }, data });
  invalidateSessionPolicy();
  await audit(session.userId, "SESSION_POLICY_UPDATE", "CenterSettings", "default", {
    oldValue: Object.fromEntries(Object.keys(data).map((k) => [k, before[k as keyof typeof before]])),
    newValue: data,
  });
  return NextResponse.json(await getSessionPolicy());
}
