import { NextRequest, NextResponse } from "next/server";
import { authorize } from "@/lib/api-auth";
import { currentCenterId } from "@/lib/tenant";
import { oauthDialogUrl, publicBaseUrl, signOAuthState } from "@/lib/meta";
import { ctxForCenter, resolveMetaApp } from "@/lib/meta-settings";

/** "Facebook bilan ulash" — markaz ilovasi (bo‘lmasa platforma ilovasi) ruxsat oynasiga yo‘naltiradi. ?messaging=1 — Direct xabarlari ruxsatlari bilan. */
export async function GET(req: NextRequest) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const centerId = await currentCenterId();
  if (!centerId) return NextResponse.json({ error: "Markaz topilmadi" }, { status: 404 });
  const app = await resolveMetaApp(centerId);
  if (!app) return NextResponse.redirect(new URL("/owner/integrations?meta=error&reason=app", publicBaseUrl(req.nextUrl.origin)));
  const redirectUri = `${publicBaseUrl(req.nextUrl.origin)}/api/v1/meta/oauth/callback`;
  const { version } = await ctxForCenter(centerId);
  const messaging = req.nextUrl.searchParams.get("messaging") === "1";
  return NextResponse.redirect(oauthDialogUrl(app, redirectUri, signOAuthState(centerId, session.userId, app.appId, messaging), version, messaging));
}
