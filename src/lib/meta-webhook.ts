import { after, NextRequest, NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/meta";
import { processMetaEvent, recordMetaLeadEvent } from "@/lib/meta-leads";
import { fillProfile, pageForEntry, recordMessagingEvent } from "@/lib/meta-inbox";

/** Meta webhook tasdiqlashi: hub.mode=subscribe & hub.verify_token → hub.challenge. */
export function verifyChallenge(req: NextRequest, expected: string | null | undefined) {
  const sp = req.nextUrl.searchParams;
  if (sp.get("hub.mode") === "subscribe" && expected && sp.get("hub.verify_token") === expected) {
    return new NextResponse(sp.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json({ error: "forbidden" }, { status: 403 });
}

interface LeadgenChange {
  field?: string;
  value?: { leadgen_id?: string | number; page_id?: string | number; form_id?: string | number; ad_id?: string | number };
}

/**
 * Yangi lid hodisasi (X-Hub-Signature-256 bilan imzolangan). Hodisa kirish qutisiga yoziladi va javob darhol 200 —
 * aks holda Meta qayta yuboradi va oxir-oqibat obunani o‘chiradi. Lid ma'lumoti javobdan keyin olinadi.
 */
export async function handleMetaWebhook(req: NextRequest, appSecret: string) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-hub-signature-256"), appSecret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  let body: { object?: string; entry?: { id?: string; changes?: LeadgenChange[]; messaging?: Parameters<typeof recordMessagingEvent>[2][] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  if (body.object !== "page" && body.object !== "instagram") return NextResponse.json({ ok: true, skipped: body.object ?? null });

  // Direct / Messenger xabarlari: tez yoziladi (faqat baza), mijoz profili javobdan keyin olinadi
  const newConversations: string[] = [];
  let messages = 0;
  for (const entry of body.entry ?? []) {
    if (!entry.messaging?.length || !entry.id) continue;
    const page = await pageForEntry(body.object, String(entry.id));
    if (!page) continue;
    for (const ev of entry.messaging.slice(0, 50)) {
      const r = await recordMessagingEvent(page, body.object === "instagram" ? "instagram" : "messenger", ev).catch((e) => {
        console.error("Direct xabar xatosi:", e);
        return null;
      });
      if (r) messages++;
      if (r?.isNew) newConversations.push(r.conversationId);
    }
  }
  if (newConversations.length) {
    after(async () => {
      for (const id of newConversations) await fillProfile(id).catch(() => 0);
    });
  }
  if (body.object === "instagram") return NextResponse.json({ ok: true, messages });

  const ids: string[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "leadgen" || !change.value?.leadgen_id) continue;
      const v = change.value;
      const id = await recordMetaLeadEvent({
        leadgenId: String(v.leadgen_id),
        pageId: String(v.page_id ?? entry.id ?? ""),
        formId: v.form_id ? String(v.form_id) : null,
        adId: v.ad_id ? String(v.ad_id) : null,
        via: "webhook",
      });
      if (id) ids.push(id);
    }
  }
  if (ids.length) {
    after(async () => {
      for (const id of ids) await processMetaEvent(id).catch((e) => console.error("Meta lid xatosi:", e));
    });
  }
  return NextResponse.json({ ok: true, received: ids.length, messages });
}
