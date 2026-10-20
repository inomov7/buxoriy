import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyToken } from "@/lib/jwt";
import { revokeSessions } from "@/lib/sessions";

/** Joriy sessiyani bazada ham yopadi — token boshqa joyda qayta ishlatilolmaydi. */
async function closeCurrent(req: NextRequest) {
  const cookieStore = await cookies();
  const bearer = req.headers.get("authorization");
  const token = bearer?.startsWith("Bearer ") ? bearer.slice(7).trim() : cookieStore.get("auth-token")?.value;
  const payload = token ? await verifyToken(token) : null;
  if (payload?.sid) await revokeSessions([payload.sid], "logout", payload.userId);
  cookieStore.delete("auth-token");
}

export async function POST(req: NextRequest) {
  await closeCurrent(req);
  return NextResponse.json({
    success: true,
    message: "Tizimdan muvaffaqiyatli chiqildi",
  });
}

/**
 * Sessiya tugatilgan bo'lsa sahifalar shu yerga yo'naltiradi: cookie o'chiriladi va
 * login sahifasida sabab ko'rsatiladi (aks holda middleware /login ↔ panel orasida aylanadi).
 */
export async function GET(req: NextRequest) {
  const cookieStore = await cookies();
  cookieStore.delete("auth-token");
  const reason = req.nextUrl.searchParams.get("reason") === "session_ended" ? "?reason=session_ended" : "";
  return NextResponse.redirect(new URL(`/login${reason}`, req.url));
}
