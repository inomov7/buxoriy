"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Copy, Megaphone, KeyRound, Link2, Loader2, RefreshCw, Trash2, Webhook } from "lucide-react";
import { ago, api, btnGhost, btnPrimary, errText, fmtDate, inputCls, Panel, Pill, useStableToast } from "@/components/growth/common";
import { ApiKeysCard } from "@/components/integrations/api-keys-card";
import { LeadRulesCard } from "@/components/integrations/lead-rules-card";
import { AudiencesCard } from "@/components/integrations/audiences-card";
import { TikTokCard } from "@/components/integrations/tiktok-card";
import { LeadApisCard } from "@/components/integrations/lead-apis-card";

interface MetaState {
  app: { configured: boolean; verifyTokenSet: boolean; webhookUrl: string; redirectUri: string; graphVersion: string };
  stats: { last24h: number; last7d: number; pending: number; failed: number };
  pages: {
    id: string;
    pageId: string;
    name: string;
    status: "ACTIVE" | "ERROR" | "DISCONNECTED";
    subscribed: boolean;
    messaging: boolean;
    igUsername: string | null;
    connectedVia: string;
    lastLeadAt: string | null;
    lastSyncAt: string | null;
    lastError: string | null;
    lastErrorAt: string | null;
    forms: { id: string; name: string; status: string | null }[];
    createdAt: string;
  }[];
  events: {
    id: string;
    leadgenId: string;
    via: string;
    status: "PENDING" | "DONE" | "FAILED" | "IGNORED";
    attempts: number;
    duplicate: boolean;
    lastError: string | null;
    leadId: string | null;
    receivedAt: string;
    nextAttemptAt: string | null;
  }[];
}

const OAUTH_ERRORS: Record<string, string> = {
  app: "Platformada Facebook ilovasi sozlanmagan — quyidagi «Qo‘lda ulash» usulidan foydalaning yoki platforma egasiga murojaat qiling.",
  denied: "Facebook oynasida ruxsat berilmadi.",
  state: "Ulash havolasining muddati o‘tgan — qaytadan «Facebook bilan ulash» ni bosing.",
  token: "Facebook tokenini olib bo‘lmadi — qaytadan urinib ko‘ring.",
  nopages: "Hisobingizda boshqaradigan Facebook sahifasi topilmadi (Instagram akkaunt Facebook sahifasiga bog‘langan bo‘lishi kerak).",
  oauth: "Facebook bilan ulanishda xato.",
};

/** Facebook ruxsat oynasiga to‘liq sahifa o‘tishi (API manzili Facebook'ga yo‘naltiradi). */
function goConnect(messaging = false) {
  window.location.assign(`${window.location.origin}/api/v1/owner/integrations/meta/connect${messaging ? "?messaging=1" : ""}`);
}

function copy(text: string, toast: ReturnType<typeof useStableToast>) {
  navigator.clipboard.writeText(text).then(
    () => toast.success("Nusxalandi"),
    () => toast.error("Nusxalab bo‘lmadi")
  );
}

export function LeadIntegrations() {
  return (
    <div className="space-y-6">
      <MetaCard />
      <TikTokCard />
      <LeadApisCard />
      <LeadRulesCard />
      <ConversionsCard />
      <AudiencesCard />
      <ApiKeysCard />
      <WebhookCard />
    </div>
  );
}

function MetaCard() {
  const toast = useStableToast();
  const search = useSearchParams();
  const [s, setS] = useState<MetaState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [manual, setManual] = useState({ accessToken: "", pageId: "" });
  const [showManual, setShowManual] = useState(false);

  const load = useCallback(async () => {
    try {
      setS(await api<MetaState>("/api/v1/owner/integrations/meta"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  // Facebook oynasidan qaytgandagi natija
  useEffect(() => {
    const r = search.get("meta");
    if (r === "connected") {
      const n = Number(search.get("pages") ?? 0);
      const c = Number(search.get("conflicts") ?? 0);
      toast.success(`${n} ta sahifa ulandi${c ? `, ${c} tasi boshqa markazga ulangan` : ""}`);
    } else if (r === "error") {
      toast.error(OAUTH_ERRORS[search.get("reason") ?? ""] ?? OAUTH_ERRORS.oauth);
    }
  }, [search, toast]);

  const act = async (id: string, action: string, extra: Record<string, unknown> = {}) => {
    setBusy(`${id}:${action}`);
    try {
      const r = await api<{ found?: number; added?: number }>(`/api/v1/owner/integrations/meta/${id}`, { method: "PATCH", json: { action, ...extra } });
      toast.success(
        action === "resubscribe"
          ? "Webhook obunasi yangilandi"
          : action === "messaging"
            ? extra.enable === false
              ? "Direct xabarlari o‘chirildi"
              : `Direct xabarlari yoqildi${(r as { instagram?: string | null }).instagram ? ` (@${(r as { instagram?: string | null }).instagram})` : ""}`
            : `Tekshirildi: ${r.found ?? 0} ta lid, ${r.added ?? 0} tasi yangi`
      );
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (id: string, name: string) => {
    if (!confirm(`"${name}" sahifasi uzilsinmi? Yangi lidlar kelmay qoladi (kelganlari CRM'da qoladi).`)) return;
    setBusy(`${id}:delete`);
    try {
      await api(`/api/v1/owner/integrations/meta/${id}`, { method: "DELETE" });
      toast.success("Sahifa uzildi");
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const connectManual = async () => {
    setBusy("manual");
    try {
      const r = await api<{ name: string; warning: string | null }>("/api/v1/owner/integrations/meta", { method: "POST", json: manual });
      toast.success(`"${r.name}" ulandi`);
      if (r.warning) toast.info(r.warning);
      setManual({ accessToken: "", pageId: "" });
      setShowManual(false);
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  if (!s) {
    return (
      <Panel title="Instagram va Facebook reklama lidlari" icon={<Megaphone className="w-4 h-4 text-blue-600" />}>
        <Loader2 className="w-5 h-5 animate-spin" />
      </Panel>
    );
  }

  return (
    <Panel
      title="Instagram va Facebook reklama lidlari"
      icon={<Megaphone className="w-4 h-4 text-blue-600" />}
      action={
        s.app.configured ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => goConnect(true)} className={btnGhost} title="Lidlar + Instagram Direct va Messenger xabarlari (ilova App Review’dan o‘tgan bo‘lishi kerak)">
              Direct bilan ulash
            </button>
            <button type="button" onClick={() => goConnect()} className={btnPrimary}>
              <Link2 className="w-4 h-4" /> Facebook bilan ulash
            </button>
          </div>
        ) : null
      }
    >
      <div className="space-y-5">
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Instagram yoki Facebook’dagi «Lid formasi» reklamasidan ariza qoldirgan har bir mijoz bir necha soniyada «Leadlar» ga tushadi. Reklama o‘chirib-yoqilsa yoki
          yangi kampaniya/forma ochilsa ham hech narsani qayta ulash shart emas. Webhook kelmay qolsa, CRM har 5 daqiqada lidlarni o‘zi tekshirib oladi.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ["24 soatda", s.stats.last24h],
            ["7 kunda", s.stats.last7d],
            ["Navbatda", s.stats.pending],
            ["Xato (qayta urinadi)", s.stats.failed],
          ].map(([k, v]) => (
            <div key={k} className="p-3 rounded-xl bg-[hsl(var(--muted))]/60">
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{k}</p>
              <p className="text-lg font-bold text-[hsl(var(--foreground))]">{v}</p>
            </div>
          ))}
        </div>

        {/* Ulangan sahifalar */}
        {s.pages.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-[hsl(var(--border))] text-sm text-[hsl(var(--muted-foreground))]">
            Hali sahifa ulanmagan.{" "}
            {s.app.configured ? "«Facebook bilan ulash» ni bosing va reklama berilayotgan sahifani tanlang." : "Quyidagi «Qo‘lda ulash» orqali sahifa tokenini kiriting."}
          </div>
        ) : (
          <div className="space-y-3">
            {s.pages.map((p) => (
              <div key={p.id} className="p-4 rounded-xl border border-[hsl(var(--border))] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[hsl(var(--foreground))] flex items-center gap-2">
                      {p.name}
                      {p.status === "ACTIVE" ? <Pill tone="green">Ishlayapti</Pill> : <Pill tone="red">Muammo</Pill>}
                      {p.subscribed ? <Pill tone="sky">Webhook</Pill> : <Pill tone="amber">Faqat 5 daqiqalik tekshiruv</Pill>}
                      {p.messaging && <Pill tone="violet">Direct{p.igUsername ? ` · @${p.igUsername}` : ""}</Pill>}
                    </p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
                      ID {p.pageId} · {p.connectedVia === "oauth" ? "Facebook orqali ulangan" : "Qo‘lda ulangan"} · {fmtDate(p.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className={btnGhost} disabled={!!busy} onClick={() => act(p.id, "sync")}>
                      {busy === `${p.id}:sync` ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Tekshirish
                    </button>
                    <button
                      className={btnGhost}
                      disabled={!!busy}
                      onClick={() => {
                        const d = prompt("Oxirgi necha kunlik lidlar olinsin? (1–90)", "7");
                        if (d) act(p.id, "backfill", { days: Number(d) });
                      }}
                    >
                      {busy === `${p.id}:backfill` && <Loader2 className="w-4 h-4 animate-spin" />} Eski lidlar
                    </button>
                    {!p.subscribed && (
                      <button className={btnGhost} disabled={!!busy} onClick={() => act(p.id, "resubscribe")}>
                        Webhook’ni yoqish
                      </button>
                    )}
                    <button
                      className={btnGhost}
                      disabled={!!busy}
                      title="Instagram Direct va Messenger xabarlari CRM’ga tushadi (sahifa tokenida pages_messaging / instagram_manage_messages ruxsati kerak)"
                      onClick={() => act(p.id, "messaging", { enable: !p.messaging })}
                    >
                      {busy === `${p.id}:messaging` && <Loader2 className="w-4 h-4 animate-spin" />} {p.messaging ? "Direct’ni o‘chirish" : "Direct xabarlarini yoqish"}
                    </button>
                    <button className={`${btnGhost} text-rose-600`} disabled={!!busy} onClick={() => disconnect(p.id, p.name)} title="Uzish">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-[hsl(var(--muted-foreground))]">Oxirgi lid: </span>
                    <b>{p.lastLeadAt ? ago(p.lastLeadAt) : "hali yo‘q"}</b>
                  </div>
                  <div>
                    <span className="text-[hsl(var(--muted-foreground))]">Oxirgi tekshiruv: </span>
                    <b>{p.lastSyncAt ? ago(p.lastSyncAt) : "kutilmoqda"}</b>
                  </div>
                  <div>
                    <span className="text-[hsl(var(--muted-foreground))]">Lid formalari: </span>
                    <b>{p.forms.length}</b>
                  </div>
                </div>
                {p.forms.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {p.forms.slice(0, 12).map((f) => (
                      <span key={f.id} className="px-2 py-0.5 rounded-lg bg-[hsl(var(--muted))] text-[11px]" title={f.status ?? ""}>
                        {f.name}
                        {f.status && f.status !== "ACTIVE" ? ` (${f.status.toLowerCase()})` : ""}
                      </span>
                    ))}
                  </div>
                )}
                {p.lastError && (
                  <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {p.lastError}
                      {p.lastErrorAt ? ` · ${ago(p.lastErrorAt)}` : ""}
                      {p.status === "ERROR" && s.app.configured && (
                        <>
                          {" "}
                          <button type="button" onClick={() => goConnect()} className="underline font-semibold cursor-pointer">
                            Qayta ulash
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Qo‘lda ulash */}
        <div className="rounded-xl border border-[hsl(var(--border))]">
          <button type="button" onClick={() => setShowManual((v) => !v)} className="w-full flex items-center justify-between p-3 text-sm font-semibold cursor-pointer">
            <span className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[hsl(var(--muted-foreground))]" /> Qo‘lda ulash (sahifa tokeni bilan)
            </span>
            <span className="text-[hsl(var(--muted-foreground))]">{showManual ? "−" : "+"}</span>
          </button>
          {showManual && (
            <div className="p-3 pt-0 space-y-3">
              <ol className="text-xs text-[hsl(var(--muted-foreground))] list-decimal pl-4 space-y-1">
                <li>developers.facebook.com → Tools → Graph API Explorer’ni oching.</li>
                <li>
                  Ruxsatlar: <code>leads_retrieval</code>, <code>pages_show_list</code>, <code>pages_read_engagement</code>, <code>pages_manage_metadata</code>,{" "}
                  <code>pages_manage_ads</code> → «Generate Access Token».
                </li>
                <li>«User or Page» dan reklama sahifangizni tanlang va tokenni nusxalab shu yerga qo‘ying (sahifa ID ixtiyoriy).</li>
              </ol>
              <textarea
                value={manual.accessToken}
                onChange={(e) => setManual((m) => ({ ...m, accessToken: e.target.value.trim() }))}
                rows={3}
                placeholder="EAAB… (sahifa tokeni)"
                className={`${inputCls} h-auto py-2 font-mono text-xs`}
              />
              <div className="flex gap-2">
                <input value={manual.pageId} onChange={(e) => setManual((m) => ({ ...m, pageId: e.target.value.trim() }))} placeholder="Sahifa ID (foydalanuvchi tokeni bo‘lsa)" className={inputCls} />
                <button className={btnPrimary} disabled={busy === "manual" || manual.accessToken.length < 20} onClick={connectManual}>
                  {busy === "manual" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Ulash
                </button>
              </div>
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">Token shifrlangan holda saqlanadi va hech kimga ko‘rsatilmaydi.</p>
            </div>
          )}
        </div>

        {/* Platforma sozlamasi (Creator uchun ma'lumot) */}
        {!s.app.configured && (
          <div className="p-3 rounded-xl bg-[hsl(var(--muted))]/50 text-xs text-[hsl(var(--muted-foreground))] space-y-1">
            <p className="font-semibold text-[hsl(var(--foreground))]">«Facebook bilan ulash» tugmasi uchun (platforma egasi bir marta sozlaydi):</p>
            <p>
              .env: <code>META_APP_ID</code>, <code>META_APP_SECRET</code>, <code>META_WEBHOOK_VERIFY_TOKEN</code>, <code>PUBLIC_BASE_URL</code>
            </p>
            <p>
              Facebook ilovasida — OAuth qaytish manzili: <code className="break-all">{s.app.redirectUri}</code>; Webhook (Page → leadgen): <code className="break-all">{s.app.webhookUrl}</code>
            </p>
          </div>
        )}

        {/* Oxirgi hodisalar */}
        {s.events.length > 0 && (
          <div>
            <p className="text-xs font-bold uppercase text-[hsl(var(--muted-foreground))] mb-2">Oxirgi hodisalar</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <tbody>
                  {s.events.map((e) => (
                    <tr key={e.id} className="border-t border-[hsl(var(--border))]">
                      <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(e.receivedAt, true)}</td>
                      <td className="py-1.5 pr-3">{e.via === "webhook" ? "Webhook" : "Tekshiruv"}</td>
                      <td className="py-1.5 pr-3">
                        {e.status === "DONE" ? (
                          <Pill tone="green">{e.duplicate ? "Takroriy — qo‘shildi" : "Lid yaratildi"}</Pill>
                        ) : e.status === "FAILED" ? (
                          <Pill tone="amber">Qayta urinadi ({e.attempts})</Pill>
                        ) : e.status === "IGNORED" ? (
                          <Pill tone="muted">O‘tkazildi</Pill>
                        ) : (
                          <Pill tone="sky">Navbatda</Pill>
                        )}
                      </td>
                      <td className="py-1.5 text-[hsl(var(--muted-foreground))]">{e.lastError ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}

interface CapiState {
  config: { datasetId: string; enabled: boolean; testEventCode: string | null; lastSentAt: string | null; lastError: string | null; lastErrorAt: string | null } | null;
  stages: { stage: string; event: string; label: string }[];
  stats: { pending: number; sent: number; failed: number; skipped: number };
  recent: { id: string; lead: string; label: string; status: "PENDING" | "SENT" | "FAILED" | "SKIPPED"; attempts: number; lastError: string | null; eventTime: string; sentAt: string | null }[];
}

/** Lid bosqichlarini Meta'ga qaytarish — reklama sifatli lidlarga optimallashadi. */
function ConversionsCard() {
  const toast = useStableToast();
  const [s, setS] = useState<CapiState | null>(null);
  const [form, setForm] = useState({ datasetId: "", accessToken: "", testEventCode: "", enabled: true });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<CapiState>("/api/v1/owner/integrations/meta/conversions");
      setS(r);
      setForm((f) => ({ ...f, datasetId: r.config?.datasetId ?? "", testEventCode: r.config?.testEventCode ?? "", enabled: r.config?.enabled ?? true, accessToken: "" }));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const save = async () => {
    setBusy(true);
    try {
      await api("/api/v1/owner/integrations/meta/conversions", { method: "PUT", json: form });
      toast.success("Saqlandi — lid natijalari Meta’ga yuboriladi");
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm("Conversions API o‘chirilsinmi? Token o‘chiriladi, navbatdagi hodisalar yuborilmaydi.")) return;
    setBusy(true);
    try {
      await api("/api/v1/owner/integrations/meta/conversions", { method: "DELETE" });
      toast.success("O‘chirildi");
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Lid natijalarini Meta’ga yuborish (Conversions API)" icon={<RefreshCw className="w-4 h-4 text-pink-500" />}>
      {!s ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <div className="space-y-4 text-sm">
          <p className="text-[hsl(var(--muted-foreground))]">
            Operator lidni «Sifatli»/«Sifatsiz» deb belgilasa, lid o‘quvchiga aylansa yoki to‘lov qilsa — bu Meta’ga qaytariladi. Reklama kampaniyasida maqsad{" "}
            <b>«Conversion leads»</b> tanlansa, Facebook reklamani faqat ariza qoldiradiganlarga emas, haqiqatan o‘qishga keladigan odamlarga ko‘rsatadi. Faqat Meta lid
            formasidan kelgan lidlar yuboriladi.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {s.stages.map((st) => (
              <span key={st.stage} className="px-2 py-0.5 rounded-lg bg-[hsl(var(--muted))] text-[11px]">
                {st.label} → <code>{st.event}</code>
              </span>
            ))}
          </div>

          {s.config && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                ["Yuborildi (7 kun)", s.stats.sent],
                ["Navbatda", s.stats.pending],
                ["Xato (qayta urinadi)", s.stats.failed],
                ["O‘tkazildi", s.stats.skipped],
              ].map(([k, v]) => (
                <div key={k} className="p-3 rounded-xl bg-[hsl(var(--muted))]/60">
                  <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{k}</p>
                  <p className="text-lg font-bold text-[hsl(var(--foreground))]">{v}</p>
                </div>
              ))}
            </div>
          )}
          {s.config?.lastError && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {s.config.lastError}
                {s.config.lastErrorAt ? ` · ${ago(s.config.lastErrorAt)}` : ""}
              </span>
            </div>
          )}
          {s.config?.lastSentAt && !s.config.lastError && <p className="text-xs text-emerald-600">Oxirgi yuborish: {ago(s.config.lastSentAt)}</p>}

          <div className="grid sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold">Dataset (Pixel) ID</span>
              <input value={form.datasetId} onChange={(e) => setForm({ ...form, datasetId: e.target.value.trim() })} placeholder="Events Manager → Datasets" className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Conversions API tokeni</span>
              <input
                type="password"
                autoComplete="off"
                value={form.accessToken}
                onChange={(e) => setForm({ ...form, accessToken: e.target.value.trim() })}
                placeholder={s.config ? "Saqlangan (o‘zgartirish uchun yangisini kiriting)" : "Dataset → Settings → Generate access token"}
                className={`${inputCls} font-mono`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Test kodi (ixtiyoriy)</span>
              <input value={form.testEventCode} onChange={(e) => setForm({ ...form, testEventCode: e.target.value.trim() })} placeholder="TEST12345 — Events Manager → Test events" className={inputCls} />
            </label>
            <label className="flex items-center gap-2 self-end h-10 cursor-pointer">
              <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
              <span className="text-sm">Yoqilgan</span>
            </label>
          </div>
          <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
            Test kodi kiritilsa hodisalar Events Manager’ning «Test events» bo‘limida ko‘rinadi — tekshirib bo‘lgach kodni o‘chiring. Token shifrlangan holda saqlanadi.
          </p>
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || !form.datasetId || (!s.config && !form.accessToken)} onClick={save}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
            </button>
            {s.config && (
              <button className={`${btnGhost} text-rose-600`} disabled={busy} onClick={remove}>
                <Trash2 className="w-4 h-4" /> O‘chirish
              </button>
            )}
          </div>

          {s.recent.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase text-[hsl(var(--muted-foreground))] mb-2">Oxirgi hodisalar</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <tbody>
                    {s.recent.map((e) => (
                      <tr key={e.id} className="border-t border-[hsl(var(--border))]">
                        <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(e.eventTime, true)}</td>
                        <td className="py-1.5 pr-3">{e.lead}</td>
                        <td className="py-1.5 pr-3">{e.label}</td>
                        <td className="py-1.5 pr-3">
                          {e.status === "SENT" ? (
                            <Pill tone="green">Yuborildi</Pill>
                          ) : e.status === "FAILED" ? (
                            <Pill tone="amber">Qayta urinadi ({e.attempts})</Pill>
                          ) : e.status === "SKIPPED" ? (
                            <Pill tone="muted">O‘tkazildi</Pill>
                          ) : (
                            <Pill tone="sky">Navbatda</Pill>
                          )}
                        </td>
                        <td className="py-1.5 text-[hsl(var(--muted-foreground))]">{e.lastError ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

function WebhookCard() {
  const toast = useStableToast();
  const [w, setW] = useState<{ url: string | null; last7d: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setW(await api("/api/v1/owner/integrations/webhook"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const rotate = async () => {
    if (w?.url && !confirm("Yangi manzil yaratilsinmi? Eski manzil darhol ishlamay qoladi — Zapier/Make’dagi sozlamani ham yangilang.")) return;
    setBusy(true);
    try {
      setW(await api("/api/v1/owner/integrations/webhook", { method: "POST" }));
      toast.success("Manzil tayyor");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const sample = w?.url
    ? `curl -X POST "${w.url}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"Ali Valiyev","phone":"+998901234567","platform":"instagram","campaign":"Kuzgi aksiya","form":"IELTS formasi","course":"IELTS","external_id":"123"}'`
    : "";

  return (
    <Panel
      title="Universal webhook (Zapier, Make, sayt, boshqa CRM)"
      icon={<Webhook className="w-4 h-4 text-violet-500" />}
      action={
        <button className={btnGhost} disabled={busy} onClick={rotate}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} {w?.url ? "Yangilash" : "Manzil yaratish"}
        </button>
      }
    >
      {!w ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-[hsl(var(--muted-foreground))]">
            Facebook ilovasisiz ham ishlaydi: Zapier/Make’dagi «Facebook Lead Ads → Webhook», sayt formasi yoki boshqa tizim shu manzilga POST yuborsa, lid «Leadlar» ga tushadi.
            Bir xil <code>external_id</code> qayta yuborilsa ikkinchi lid yaratilmaydi.
          </p>
          {w.url ? (
            <>
              <div className="flex gap-2">
                <input readOnly value={w.url} className={`${inputCls} font-mono text-xs`} />
                <button className={btnGhost} onClick={() => copy(w.url!, toast)} title="Nusxa olish">
                  <Copy className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">Oxirgi 7 kunda shu manzil orqali: {w.last7d} ta lid</p>
              <details className="text-xs">
                <summary className="cursor-pointer font-semibold">Maydonlar va namuna</summary>
                <p className="mt-2 text-[hsl(var(--muted-foreground))]">
                  <code>name</code> (yoki <code>full_name</code>, <code>first_name</code>+<code>last_name</code>), <code>phone</code>, <code>email</code>, <code>course</code>,{" "}
                  <code>platform</code> (instagram/facebook/website), <code>campaign</code>, <code>adset</code>, <code>ad</code>, <code>form</code>, <code>external_id</code>,{" "}
                  <code>note</code>. Meta formatidagi <code>field_data</code> ham qabul qilinadi; boshqa maydonlar formadagi javoblar sifatida saqlanadi.
                </p>
                <pre className="mt-2 p-3 rounded-xl bg-[hsl(var(--muted))] overflow-x-auto whitespace-pre-wrap break-all">{sample}</pre>
              </details>
            </>
          ) : (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">Manzil hali yaratilmagan.</p>
          )}
        </div>
      )}
    </Panel>
  );
}
