import { NextRequest, NextResponse } from "next/server";
import { getCenterSettings } from "@/lib/center";

/** Ommaviy ma'lumot: mobil ilova va maxfiylik siyosati sahifasi uchun. ?centerId= — tanlangan markaz. */
export async function GET(req: NextRequest) {
  const centerId = req.nextUrl.searchParams.get("centerId");
  const s = await getCenterSettings(centerId || undefined);
  return NextResponse.json({
    centerName: s.centerName,
    phone: s.phone,
    email: s.email,
    address: s.address,
    telegram: s.telegram,
    workingHours: s.workingHours,
  });
}
