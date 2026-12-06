"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, KeyRound, Link2, Loader2, RefreshCw } from "lucide-react";
import { ago, api, btnGhost, btnPrimary, errText, inputCls, Panel, Pill, useStableToast } from "@/components/growth/common";

interface Keys {
  links: { metaWebhook: string; metaWebhookCenter: string; oauthRedirect: string; inboundWebhook: string | null; qualityApi: string | null; tiktokWebhook: string | null; health: string };
  meta: {
    appId: string | null;
    appSecret: string | null;
    verifyToken: string;
    graphVersion: string | null;
    defaultGraphVersion: string;
    platformApp: boolean;
    adAccountId: string | null;
    adsToken: string | null;
    currencyRate: number | null;
    spendSyncedAt: string | null;
    spendError: string | null;
    spendErrorAt: string | null;
  };
  capi: { datasetId: string; enabled: boolean; testEventCode: string | null } | null;
}

function Row({ label, value, hint, onRotate, busy }: { label: string; value: string | null; hint?: string; onRotate?: () => void; busy?: boolean }) {
  const toast = useStableToast();
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[hsl(var(--foreground))]">{label}</span>
        {onRotate && (
          <button type="button" onClick={onRotate} disabled={busy} className="text-[11px] text-[hsl(var(--primary))] hover:underline cursor-pointer disabled:opacity-50">
            {value ? "Yangilash" : "Yaratish"}
          </button>
        )}
      </div>
      {value ? (
        <div className="flex gap-2">
          <input readOnly value={value} onFocus={(e) => e.currentTarget.select()} className={`${inputCls} font-mono text-xs`} />
          <button
            type="button"
            className={btnGhost}
            title="Nusxa olish"
            onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Nusxalandi"), () => toast.error("Nusxalab bo‘lmadi"))}
          >
            <Copy className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">Hali yaratilmagan</p>
      )}
      {hint && <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{hint}</p>}
    </div>
  );
}

/** Sozlamalar → API havolalari va kalitlar: lid tushirish va sifat belgilash manzillari, Meta ID / kalitlar. */
export function ApiKeysCard() {
  const toast = useStableToast();
  const [k, setK] = useState<Keys | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [app, setApp] = useState({ appId: "", appSecret: "", graphVersion: "" });
  const [ads, setAds] = useState({ adAccountId: "", adsToken: "", currencyRate: "" });

  const apply = useCallback((r: Keys) => {
    setK(r);
    setApp({ appId: r.meta.appId ?? "", appSecret: "", graphVersion: r.meta.graphVersion ?? "" });
    setAds({ adAccountId: r.meta.adAccountId ?? "", adsToken: "", currencyRate: r.meta.currencyRate ? String(r.meta.currencyRate) : "" });
  }, []);

  const load = useCallback(async () => {
    try {
      apply(await api<Keys>("/api/v1/owner/integrations/keys"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [apply, toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const run = async (tag: string, fn: () => Promise<Keys | unknown>, ok: string) => {
    setBusy(tag);
    try {
      const r = await fn();
      if (r && typeof r === "object" && "links" in r) apply(r as Keys);
      else await load();
      toast.success(ok);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };
  const rotate = (target: string, warn: string) => {
    if (!confirm(warn)) return;
    void run(target, () => api("/api/v1/owner/integrations/keys", { method: "POST", json: { action: "rotate", target } }), "Yangilandi");
  };
  const put = (tag: string, json: Record<string, unknown>, ok: string) => run(tag, () => api("/api/v1/owner/integrations/keys", { method: "PUT", json }), ok);

  if (!k) {
    return (
      <Panel title="API havolalari va kalitlar" icon={<KeyRound className="w-4 h-4 text-violet-500" />}>
        <Loader2 className="w-5 h-5 animate-spin" />
      </Panel>
    );
  }
  const centerApp = Boolean(k.meta.appId);
  return (
    <Panel title="API havolalari va kalitlar" icon={<KeyRound className="w-4 h-4 text-violet-500" />}>
      <div className="space-y-6 text-sm">
        {/* Havolalar */}
        <section className="space-y-3">
          <h3 className="text-xs font-bold uppercase text-[hsl(var(--muted-foreground))] flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5" /> Lid tushirish va sifat belgilash havolalari
          </h3>
          <Row
            label="Meta (Instagram/Facebook) webhook — Callback URL"
            value={k.links.metaWebhook}
            hint={centerApp ? "Facebook ilovangiz → Webhooks → Page → leadgen. Verify token — pastda." : "Platforma ilovasi ishlatilmoqda. O‘z ilovangizni kiritsangiz, markazning alohida manzili beriladi."}
          />
          <Row
            label="Webhook verify token"
            value={k.meta.verifyToken}
            hint="Facebook ilovasida Webhook’ni tasdiqlashda «Verify token» maydoniga kiriting (faqat o‘z ilovangiz uchun)."
            busy={busy === "verifyToken"}
            onRotate={() => rotate("verifyToken", "Verify token yangilansinmi? Facebook ilovasidagini ham almashtirishingiz kerak bo‘ladi.")}
          />
          {centerApp && (
            <Row
              label="Markaz webhook manzili (o‘z ilovangiz uchun)"
              value={k.links.metaWebhookCenter}
              busy={busy === "webhookToken"}
              onRotate={() => rotate("webhookToken", "Webhook manzili yangilansinmi? Eski manzil darhol ishlamay qoladi — Facebook ilovasidagini ham almashtiring.")}
            />
          )}
          <Row label="OAuth qaytish manzili (Valid OAuth Redirect URI)" value={k.links.oauthRedirect} hint="Facebook ilovasi → Facebook Login → Settings." />
          <Row
            label="Universal lid webhook (Zapier, Make, sayt formasi)"
            value={k.links.inboundWebhook}
            hint="POST — name, phone, platform, campaign, form, external_id, utm_* … Bir xil external_id ikki marta lid yaratmaydi."
            busy={busy === "leadToken"}
            onRotate={() => rotate("leadToken", "Lid API kaliti yangilansinmi? Eski webhook va sifat API manzillari darhol ishlamay qoladi.")}
          />
          <Row
            label="Sifat API (lidni sifatli/sifatsiz belgilash)"
            value={k.links.qualityApi}
            hint={'POST — {"lead_id" | "external_id" (Meta lid) | "phone", "quality": "qualified" | "unqualified" | "unrated", "reason"}. Natija Meta’ga ham yuboriladi.'}
          />
          <Row
            label="TikTok lid formalari webhook"
            value={k.links.tiktokWebhook}
            hint="TikTok Ads Manager → Leads Center → CRM integration (Custom API with Webhooks) yoki Zapier. Manzil va imzo siri — Integratsiyalar → TikTok."
          />
          <Row label="Monitoring (uptime tekshiruvi)" value={k.links.health} hint="UptimeRobot va h.k. shu manzilni tekshiradi; CRM to‘xtasa xabar beradi." />
        </section>

        {/* Facebook ilovasi */}
        <section className="space-y-3 pt-4 border-t border-[hsl(var(--border))]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase text-[hsl(var(--muted-foreground))]">Facebook ilovasi (ixtiyoriy — o‘z ilovangiz)</h3>
            {centerApp ? <Pill tone="green">O‘z ilovangiz</Pill> : k.meta.platformApp ? <Pill tone="sky">Platforma ilovasi</Pill> : <Pill tone="amber">Sozlanmagan</Pill>}
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold">App ID</span>
              <input value={app.appId} onChange={(e) => setApp({ ...app, appId: e.target.value.trim() })} placeholder="123456789012345" className={`${inputCls} font-mono`} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">App Secret</span>
              <input
                type="password"
                autoComplete="off"
                value={app.appSecret}
                onChange={(e) => setApp({ ...app, appSecret: e.target.value.trim() })}
                placeholder={k.meta.appSecret ? "Saqlangan (o‘zgartirish uchun yangisi)" : "32 belgili hex"}
                className={`${inputCls} font-mono`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Graph API versiyasi</span>
              <input value={app.graphVersion} onChange={(e) => setApp({ ...app, graphVersion: e.target.value.trim() })} placeholder={k.meta.defaultGraphVersion} className={`${inputCls} font-mono`} />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className={btnPrimary}
              disabled={!!busy || (!app.appId && !app.graphVersion)}
              onClick={() =>
                put(
                  "app",
                  { ...(app.appId ? { appId: app.appId, ...(app.appSecret ? { appSecret: app.appSecret } : {}) } : {}), graphVersion: app.graphVersion },
                  "Saqlandi va Facebook’da tekshirildi"
                )
              }
            >
              {busy === "app" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
            </button>
            {centerApp && (
              <button
                className={btnGhost}
                disabled={!!busy}
                onClick={() => confirm("O‘z ilovangiz kalitlari o‘chirilsinmi? Platforma ilovasiga qaytiladi.") && put("app", { clear: ["app"] }, "O‘chirildi")}
              >
                Ilovani o‘chirish
              </button>
            )}
          </div>
        </section>

        {/* Reklama hisobi */}
        <section className="space-y-3 pt-4 border-t border-[hsl(var(--border))]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase text-[hsl(var(--muted-foreground))]">Reklama hisobi — xarajatni avtomatik olish</h3>
            {k.meta.spendSyncedAt && <span className="text-[11px] text-[hsl(var(--muted-foreground))]">Oxirgi: {ago(k.meta.spendSyncedAt)}</span>}
          </div>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            Ulansa, har 3 soatda kampaniyalar xarajati olinadi va Marketing → «Kampaniyalar» jadvalida 1 lid, 1 sifatli lid va 1 o‘quvchi narxi hamda ROI avtomatik chiqadi.
            Token: Business Manager → System users → <code>ads_read</code> ruxsatli token.
          </p>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold">Reklama hisobi ID</span>
              <input value={ads.adAccountId} onChange={(e) => setAds({ ...ads, adAccountId: e.target.value.trim() })} placeholder="act_1234567890" className={`${inputCls} font-mono`} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Token (ads_read)</span>
              <input
                type="password"
                autoComplete="off"
                value={ads.adsToken}
                onChange={(e) => setAds({ ...ads, adsToken: e.target.value.trim() })}
                placeholder={k.meta.adsToken ? `Saqlangan ${k.meta.adsToken}` : "EAAB…"}
                className={`${inputCls} font-mono`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Valyuta kursi (1 birlik = so‘m)</span>
              <input value={ads.currencyRate} onChange={(e) => setAds({ ...ads, currencyRate: e.target.value.replace(/\D/g, "") })} placeholder="Hisob USD bo‘lsa, masalan 12800" className={inputCls} />
            </label>
          </div>
          {k.meta.spendError && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{k.meta.spendError}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className={btnPrimary}
              disabled={!!busy || !ads.adAccountId}
              onClick={() =>
                put(
                  "ads",
                  { adAccountId: ads.adAccountId, ...(ads.adsToken ? { adsToken: ads.adsToken } : {}), currencyRate: ads.currencyRate ? Number(ads.currencyRate) : null },
                  "Saqlandi — oxirgi 30 kun xarajati fonda olinmoqda"
                )
              }
            >
              {busy === "ads" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
            </button>
            {k.meta.adAccountId && (
              <>
                <button className={btnGhost} disabled={!!busy} onClick={() => run("sync", () => api("/api/v1/owner/integrations/keys", { method: "POST", json: { action: "syncSpend", days: 30 } }), "Xarajat yangilandi")}>
                  {busy === "sync" ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Hozir olish
                </button>
                <button className={btnGhost} disabled={!!busy} onClick={() => confirm("Reklama hisobi uzilsinmi?") && put("ads", { clear: ["ads"] }, "Uzildi")}>
                  Uzish
                </button>
              </>
            )}
          </div>
        </section>

        <p className="text-[11px] text-[hsl(var(--muted-foreground))] pt-2 border-t border-[hsl(var(--border))]">
          Barcha maxfiy kalitlar (App Secret, tokenlar) bazada shifrlangan holda saqlanadi va qayta ko‘rsatilmaydi. Conversions API (Dataset ID) — Integratsiyalar sahifasida
          {k.capi ? ` · ulangan: ${k.capi.datasetId}` : ""}.
        </p>
      </div>
    </Panel>
  );
}
