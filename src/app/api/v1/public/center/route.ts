import { NextResponse } from "next/server";
import { getCenterSettings } from "@/lib/center";

/** Ommaviy ma'lumot: mobil ilova va maxfiylik siyosati sahifasi uchun. */
export async function GET() {
  const s = await getCenterSettings();
  return NextResponse.json({
    centerName: s.centerName,
    phone: s.phone,
    email: s.email,
    address: s.address,
    telegram: s.telegram,
    workingHours: s.workingHours,
  });
}
