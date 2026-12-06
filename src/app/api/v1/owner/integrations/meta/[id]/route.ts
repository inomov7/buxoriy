import { NextRequest, NextResponse } from "next/server";
import { prisma, systemPrisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { metaErrorText, pageInstagramAccount, subscribePageToLeads, unsubscribePage } from "@/lib/meta";
import { syncMetaPage } from "@/lib/meta-leads";
import { openSecret } from "@/lib/secret-box";
import { ctxForPage } from "@/lib/meta-settings";

type Params = { params: Promise<{ id: string }> };

/** { action: "sync" } — hozir tekshirish; { action: "backfill", days } — oxirgi N kun lidlari; { action: "resubscribe" }. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const page = await prisma.metaPage.findUnique({ where: { id } });
  if (!page || page.status === "DISCONNECTED") return NextResponse.json({ error: "Sahifa topilmadi" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action : "";

  try {
    if (action === "sync" || action === "backfill") {
      let since: Date | undefined;
      if (action === "backfill") {
        const days = Math.round(Number(body?.days));
        // Meta lidlarni 90 kungacha saqlaydi
        if (!Number.isInteger(days) || days < 1 || days > 90) return NextResponse.json({ error: "Kunlar soni 1–90" }, { status: 400 });
        since = new Date(Date.now() - days * 86_400_000);
      }
      const r = await syncMetaPage(page, { since });
      await audit(session.userId, action === "sync" ? "META_SYNC" : "META_BACKFILL", "MetaPage", id, { newValue: { ...r, days: body?.days ?? null } });
      return NextResponse.json({ ok: true, ...r });
    }
    if (action === "resubscribe") {
      await subscribePageToLeads(page.pageId, openSecret(page.accessToken), await ctxForPage(page), page.messaging);
      await systemPrisma.metaPage.update({ where: { id }, data: { subscribed: true, lastError: null, status: "ACTIVE" } });
      return NextResponse.json({ ok: true, subscribed: true });
    }
    // Direct xabarlarini yoqish/o‘chirish (sahifa tokenida pages_messaging / instagram_manage_messages bo‘lishi kerak)
    if (action === "messaging") {
      const enable = body?.enable !== false;
      const token = openSecret(page.accessToken);
      const ctx = await ctxForPage(page);
      await subscribePageToLeads(page.pageId, token, ctx, enable);
      const ig = enable ? await pageInstagramAccount(page.pageId, token, ctx).catch(() => null) : null;
      await systemPrisma.metaPage.update({
        where: { id },
        data: { subscribed: true, messaging: enable, igAccountId: enable ? (ig?.id ?? null) : null, igUsername: enable ? (ig?.username ?? null) : null, lastError: null, status: "ACTIVE" },
      });
      await audit(session.userId, enable ? "META_MESSAGING_ON" : "META_MESSAGING_OFF", "MetaPage", id, { newValue: { instagram: ig?.username ?? null } });
      return NextResponse.json({ ok: true, messaging: enable, instagram: ig?.username ?? null });
    }
  } catch (e) {
    return NextResponse.json({ error: metaErrorText(e) }, { status: 502 });
  }
  return NextResponse.json({ error: "Noma’lum amal" }, { status: 400 });
}

/** Uzish: token o‘chiriladi, obuna bekor qilinadi; kelgan lidlar CRM'da qoladi. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;
  const page = await prisma.metaPage.findUnique({ where: { id } });
  if (!page) return NextResponse.json({ error: "Sahifa topilmadi" }, { status: 404 });
  if (page.accessToken) {
    await unsubscribePage(page.pageId, openSecret(page.accessToken), await ctxForPage(page)).catch(() => 0);
  }
  await systemPrisma.metaPage.update({ where: { id }, data: { status: "DISCONNECTED", accessToken: "", subscribed: false } });
  await audit(session.userId, "META_DISCONNECT", "MetaPage", id, { oldValue: { pageId: page.pageId, name: page.name } });
  return NextResponse.json({ ok: true });
}
