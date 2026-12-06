import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { paymentSettingsView, savePaymentSettings, SettingsError } from "@/lib/platform-settings";

function callbackUrls(req: NextRequest) {
  const base = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/+$/, "");
  return {
    payme: `${base}/api/v1/payments/payme`,
    clickPrepare: `${base}/api/v1/payments/click/prepare`,
    clickComplete: `${base}/api/v1/payments/click/complete`,
  };
}

/** Platformaning yagona Click/Payme merchant sozlamalari (maxfiylar niqoblangan holda). */
export async function GET(req: NextRequest) {
  const { error } = await authorize(["CREATOR"]);
  if (error) return error;
  return NextResponse.json({ settings: await paymentSettingsView(), callbacks: callbackUrls(req) });
}

/**
 * Body: { values: { PAYME_MERCHANT_ID: "...", PAYME_KEY: "", ... }, clear?: ["PAYME_TEST_KEY"] }
 * Maxfiy maydon bo'sh yuborilsa — eski qiymat saqlanadi.
 */
export async function PUT(req: NextRequest) {
  const { session, error } = await authorize(["CREATOR"]);
  if (error) return error;
  const body = await req.json().catch(() => null);
  if (!body || typeof body.values !== "object" || body.values === null) {
    return NextResponse.json({ error: "Ma'lumot noto'g'ri" }, { status: 400 });
  }
  const clear = Array.isArray(body.clear) ? body.clear.filter((k: unknown): k is string => typeof k === "string") : [];
  try {
    const changed = await savePaymentSettings(body.values, clear, session.userId);
    // Qiymatlar audit'ga yozilmaydi — faqat qaysi maydonlar o'zgargani
    if (changed.length) {
      await audit(session.userId, "PAYMENT_SETTINGS_UPDATE", "PlatformSetting", "payments", {
        newValue: { changed },
      });
    }
    return NextResponse.json({ changed, settings: await paymentSettingsView(), callbacks: callbackUrls(req) });
  } catch (e) {
    if (e instanceof SettingsError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("Payment settings save error:", e);
    return NextResponse.json({ error: "Sozlamalarni saqlashda xatolik" }, { status: 500 });
  }
}
