import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

/** Brauzer sahifalari vaqti-vaqti bilan tekshiradi: sessiya tugatilgan bo'lsa — 401. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sessiya tugagan" }, { status: 401 });
  return NextResponse.json({ ok: true, sid: session.sid ?? null });
}
