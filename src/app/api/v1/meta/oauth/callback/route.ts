import { after, NextRequest, NextResponse } from "next/server";
import { systemPrisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { exchangeOAuthCode, listUserPages, metaErrorText, pageInstagramAccount, publicBaseUrl, subscribePageToLeads, verifyOAuthState } from "@/lib/meta";
import { syncMetaPage } from "@/lib/meta-leads";
import { ctxForCenter, resolveMetaApp } from "@/lib/meta-settings";
import { sealSecret } from "@/lib/secret-box";

/** Facebook ruxsat oynasidan qaytish: sahifalar va ularning tokenlari saqlanadi, leadgen'ga obuna qilinadi. */
export async function GET(req: NextRequest) {
  const base = publicBaseUrl(req.nextUrl.origin);
  const back = (q: Record<string, string>) => NextResponse.redirect(new URL(`/owner/integrations?${new URLSearchParams(q)}`, base));
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back({ meta: "error", reason: sp.get("error_reason") === "user_denied" ? "denied" : "oauth" });

  const state = verifyOAuthState(sp.get("state"));
  const session = await getSession();
  // State boshqa xodim/markaz uchun yoki muddati o‘tgan — qabul qilinmaydi
  if (!state || !session || session.userId !== state.userId || session.role !== "OWNER") return back({ meta: "error", reason: "state" });
  const code = sp.get("code");
  if (!code) return back({ meta: "error", reason: "oauth" });

  // State qaysi ilova bilan boshlangan bo‘lsa — o‘sha ilova (oradan sozlama o‘zgargan bo‘lsa — qabul qilinmaydi)
  const app = await resolveMetaApp(state.centerId);
  if (!app || app.appId !== state.appId) return back({ meta: "error", reason: "state" });
  const ctx = { ...(await ctxForCenter(state.centerId)), appSecret: app.appSecret };

  let pages;
  try {
    const userToken = await exchangeOAuthCode(app, code, `${base}/api/v1/meta/oauth/callback`, ctx);
    pages = await listUserPages(userToken, ctx);
  } catch (e) {
    console.error("Meta OAuth xatosi:", metaErrorText(e));
    return back({ meta: "error", reason: "token" });
  }
  if (!pages.length) return back({ meta: "error", reason: "nopages" });

  let connected = 0;
  let conflicts = 0;
  const toSync: string[] = [];
  for (const p of pages) {
    if (!p.access_token) continue;
    const existing = await systemPrisma.metaPage.findUnique({ where: { pageId: p.id }, select: { id: true, centerId: true, status: true, messaging: true } });
    if (existing && existing.centerId !== state.centerId && existing.status !== "DISCONNECTED") {
      conflicts++;
      continue;
    }
    let subscribed = false;
    let messaging = false;
    let lastError: string | null = null;
    let ig: { id: string; username?: string } | null = null;
    // Direct so‘ralgan (yoki avval yoqilgan) bo‘lsa — avval xabarlar bilan obuna; ruxsat bo‘lmasa faqat lidlar (ulanish buzilmaydi)
    const wantMessaging = state.messaging || Boolean(existing?.messaging && existing.centerId === state.centerId);
    if (wantMessaging) {
      try {
        await subscribePageToLeads(p.id, p.access_token, ctx, true);
        subscribed = messaging = true;
        ig = await pageInstagramAccount(p.id, p.access_token, ctx).catch(() => null);
      } catch (e) {
        lastError = `Direct xabarlari: ${metaErrorText(e)}`.slice(0, 500);
      }
    }
    if (!subscribed) {
      try {
        await subscribePageToLeads(p.id, p.access_token, ctx);
        subscribed = true;
      } catch (e) {
        lastError = `Webhook obunasi: ${metaErrorText(e)}`.slice(0, 500);
      }
    }
    const data = {
      centerId: state.centerId,
      name: p.name.slice(0, 200),
      accessToken: sealSecret(p.access_token),
      connectedVia: "oauth",
      appId: app.appId,
      connectedById: session.userId,
      status: "ACTIVE" as const,
      subscribed,
      // Lidlar bilan qayta ulanganda Direct o‘chib qolmasin: faqat Direct so‘ralganda o‘zgaradi
      ...(wantMessaging ? { messaging, igAccountId: ig?.id ?? null, igUsername: ig?.username ?? null } : {}),
      lastError,
      lastErrorAt: lastError ? new Date() : null,
    };
    const row = existing
      ? await systemPrisma.metaPage.update({ where: { id: existing.id }, data })
      : await systemPrisma.metaPage.create({ data: { ...data, pageId: p.id } });
    toSync.push(row.id);
    connected++;
  }
  await audit(session.userId, "META_CONNECT", "MetaPage", state.centerId, { newValue: { connected, conflicts, via: "oauth" } });
  // Formalar ro‘yxati va ulanishdan keyingi lidlar — fonda
  after(async () => {
    for (const id of toSync) {
      const page = await systemPrisma.metaPage.findUnique({ where: { id } });
      if (page) await syncMetaPage(page).catch(() => 0);
    }
  });
  return back({ meta: "connected", pages: String(connected), conflicts: String(conflicts) });
}
