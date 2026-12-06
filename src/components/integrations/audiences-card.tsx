"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Copy, Loader2, RefreshCw, Trash2, Users } from "lucide-react";
import { ago, api, btnGhost, btnPrimary, errText, inputCls, Panel, Pill, useStableToast } from "@/components/growth/common";

interface Audience {
  kind: string;
  audienceId: string;
  name: string;
  uploaded: number | null;
  approxCount: number | null;
  ratio: number | null;
  country: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
}
interface State {
  configured: boolean;
  adAccountId: string | null;
  kinds: { kind: string; name: string; description: string; use: string; available: number }[];
  audiences: Audience[];
}

/** Reklama auditoriyalari: o‘quvchilarni reklamadan istisno qilish va to‘lov qilganlarga o‘xshash auditoriya. */
export function AudiencesCard() {
  const toast = useStableToast();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [country, setCountry] = useState("UZ");
  const [ratio, setRatio] = useState(1);

  const load = useCallback(async () => {
    try {
      setS(await api<State>("/api/v1/owner/integrations/audiences"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (key: string, json: Record<string, unknown>, ok: string) => {
    setBusy(key);
    try {
      const r = await api<{ error?: string | null }>("/api/v1/owner/integrations/audiences", { method: "POST", json });
      if (r.error) toast.error(r.error);
      else toast.success(ok);
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success("Nusxalandi"), () => toast.error("Nusxalab bo‘lmadi"));
  const title = "Reklama auditoriyalari (Custom Audiences)";
  const icon = <Users className="w-4 h-4 text-indigo-500" />;
  if (!s) {
    return (
      <Panel title={title} icon={icon}>
        <Loader2 className="w-5 h-5 animate-spin" />
      </Panel>
    );
  }
  const byKind = new Map(s.audiences.map((a) => [a.kind, a]));
  const lookalike = byKind.get("lookalike");
  const paid = byKind.get("paid");

  return (
    <Panel title={title} icon={icon}>
      <div className="space-y-4 text-sm">
        <p className="text-[hsl(var(--muted-foreground))]">
          CRM ro‘yxatlari reklama hisobingizga har kuni avtomatik yuklanadi. Telefonlar shifrlangan (SHA-256) holda yuboriladi — Meta ochiq raqamni ko‘rmaydi.
          Ads Manager’da reklama to‘plami → Auditoriya bo‘limida <b>istisno</b> qiling: hozirgi o‘quvchilarga reklama puli sarflanmaydi.
        </p>
        {!s.configured && (
          <div className="flex gap-2 p-3 rounded-xl bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Avval «Sozlamalar → API havolalari va kalitlar» da reklama hisobi (act_…) va tokenni kiriting. Token reklama hisobida <b>ads_management</b> ruxsatiga ega bo‘lsin (Business Manager → System User).
          </div>
        )}

        <div className="divide-y divide-[hsl(var(--border))] rounded-xl border border-[hsl(var(--border))]">
          {s.kinds.map((k) => {
            const a = byKind.get(k.kind);
            return (
              <div key={k.kind} className="p-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="font-semibold flex items-center gap-2 flex-wrap">
                    {k.name} <Pill tone={k.use === "Istisno" ? "amber" : "violet"}>{k.use}</Pill>
                  </div>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">{k.description}</p>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    CRM’da: <b>{k.available.toLocaleString("ru-RU")}</b> raqam
                    {a && (
                      <>
                        {" "}· yuklangan: <b>{(a.uploaded ?? 0).toLocaleString("ru-RU")}</b>
                        {a.approxCount != null && <> · Meta topgan: ≈{a.approxCount.toLocaleString("ru-RU")}</>}
                        {a.lastSyncAt && <> · {ago(a.lastSyncAt)}</>}
                      </>
                    )}
                  </p>
                  {a && (
                    <button type="button" onClick={() => copy(a.audienceId)} className="text-[11px] font-mono text-[hsl(var(--muted-foreground))] inline-flex items-center gap-1 cursor-pointer hover:text-[hsl(var(--foreground))]">
                      ID {a.audienceId} <Copy className="w-3 h-3" />
                    </button>
                  )}
                  {a?.lastError && <p className="text-xs text-rose-600 break-words">{a.lastError}</p>}
                </div>
                <div className="flex gap-2 shrink-0">
                  {a ? (
                    <>
                      <button className={btnGhost} disabled={!!busy} onClick={() => act(`sync:${k.kind}`, { action: "sync", kind: k.kind }, "Yangilandi")}>
                        {busy === `sync:${k.kind}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Yangilash
                      </button>
                      <button
                        className={`${btnGhost} text-rose-600`}
                        disabled={!!busy}
                        title="CRM va reklama hisobidan o‘chirish"
                        onClick={() => confirm(`«${k.name}» auditoriyasi reklama hisobidan ham o‘chirilsinmi?`) && act(`rm:${k.kind}`, { action: "remove", kind: k.kind, inMeta: true }, "O‘chirildi")}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <button className={btnPrimary} disabled={!s.configured || !!busy} onClick={() => act(`en:${k.kind}`, { action: "enable", kind: k.kind }, "Auditoriya yaratildi va yuklandi")}>
                      {busy === `en:${k.kind}` ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Yaratish
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 rounded-xl border border-[hsl(var(--border))] space-y-2">
          <div className="font-semibold">O‘xshash auditoriya (Lookalike)</div>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            «To‘lov qilganlar» ga o‘xshash odamlar — Meta shu auditoriyaga reklama ko‘rsatadi. Manbada kamida 100 kishi bo‘lishi kerak; 1% — eng o‘xshashlar.
          </p>
          {lookalike && (
            <p className="text-xs">
              <b>{lookalike.name}</b>{" "}
              <button type="button" onClick={() => copy(lookalike.audienceId)} className="font-mono text-[hsl(var(--muted-foreground))] cursor-pointer">
                ID {lookalike.audienceId}
              </button>
            </p>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1">
              <span className="text-xs font-semibold">Mamlakat</span>
              <input value={country} onChange={(e) => setCountry(e.target.value.toUpperCase().slice(0, 2))} className={`${inputCls} w-20`} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">O‘xshashlik</span>
              <select value={ratio} onChange={(e) => setRatio(Number(e.target.value))} className={`${inputCls} w-28`}>
                {[1, 2, 3, 5, 10].map((r) => (
                  <option key={r} value={r}>
                    {r}%
                  </option>
                ))}
              </select>
            </label>
            <button
              className={btnPrimary}
              disabled={!paid || (paid.uploaded ?? 0) < 100 || !!busy}
              onClick={() => act("lal", { action: "lookalike", country, ratio: ratio / 100 }, "O‘xshash auditoriya yaratildi")}
            >
              {busy === "lal" ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {lookalike ? "Qayta yaratish" : "Yaratish"}
            </button>
          </div>
        </div>
      </div>
    </Panel>
  );
}
