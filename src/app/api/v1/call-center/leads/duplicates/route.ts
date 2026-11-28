import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { duplicateGroups } from "@/lib/lead-merge";

/** Bir xil telefon raqamli lidlar guruhlari. */
export async function GET() {
  const session = await getSession();
  if (!session || !["OWNER", "CALL_CENTER"].includes(session.role)) return NextResponse.json({ error: "Ruxsat yo'q" }, { status: 401 });
  return NextResponse.json({ groups: await duplicateGroups() });
}
