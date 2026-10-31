import { NextRequest, NextResponse } from "next/server";
import { getMobileAccount } from "@/lib/mobile-auth";
import { pendingSurveys } from "@/lib/surveys";

/** Javob kutilayotgan so‘rovnomalar (o‘quvchi yoki ota-ona). */
export async function GET(req: NextRequest) {
  const account = await getMobileAccount(req);
  if (!account) return NextResponse.json({ error: "Avtorizatsiyadan o'tilmagan" }, { status: 401 });
  const list = await pendingSurveys(account);
  return NextResponse.json(list.map((s) => ({ id: s.id, title: s.title, created_at: s.createdAt.toISOString() })));
}
