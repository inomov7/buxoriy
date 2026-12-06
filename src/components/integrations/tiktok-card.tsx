"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Loader2, Music2, RefreshCw } from "lucide-react";
import { ago, api, btnGhost, btnPrimary, errText, inputCls, Panel, Pill, useStableToast } from "@/components/growth/common";

interface State {
  url: string | null;
  secretSet: boolean;
  last7d: number;
  lastLeadAt: string | null;
}

/** TikTok lid formalari: webhook manzili, imzo siri, ulash yo‘riqnomasi. */
export function TikTokCard() {
  const toast = useStableToast();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState("");

  const load = useCallback(async () => {
    try {
      setS(await api<State>("/api/v1/owner/integrations/tiktok"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const post = async (json: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      await api("/api/v1/owner/integrations/tiktok", { method: "POST", json });
      toast.success(ok);
      setSecret("");
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const title = "TikTok lid formalari";
  const icon = <Music2 className="w-4 h-4" />;
  if (!s) {
    return (
      <Panel title={title} icon={icon}>
        <Loader2 className="w-5 h-5 animate-spin" />
      </Panel>
    );
  }
  return (
    <Panel
      title={title}
      icon={icon}
      action={
        <span className="text-xs text-[hsl(var(--muted-foreground))]">
          7 kunda: <b>{s.last7d}</b>
          {s.lastLeadAt ? ` · oxirgisi ${ago(s.lastLeadAt)}` : ""}
        </span>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-[hsl(var(--muted-foreground))]">
          TikTok’dagi «Instant Form» reklamasidan ariza qoldirganlar «Leadlar» ga <b>TikTok</b> manbasi bilan tushadi, sifatli/sifatsiz deb belgilanadi va kampaniyalar hisobotida ko‘rinadi.
        </p>
        {s.url ? (
          <div className="flex gap-2">
            <input readOnly value={s.url} className={`${inputCls} font-mono text-xs`} onFocus={(e) => e.target.select()} />
            <button type="button" className={btnGhost} title="Nusxa olish" onClick={() => navigator.clipboard.writeText(s.url!).then(() => toast.success("Nusxalandi"), () => toast.error("Nusxalab bo‘lmadi"))}>
              <Copy className="w-4 h-4" />
            </button>
            <button type="button" className={btnGhost} title="Yangi manzil (eskisi ishlamay qoladi)" disabled={busy} onClick={() => confirm("Yangi manzil yaratilsinmi? Eski manzil darhol ishlamay qoladi.") && post({ action: "rotate" }, "Yangi manzil yaratildi")}>
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => post({ action: "rotate" }, "Manzil yaratildi")}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Webhook manzilini yaratish
          </button>
        )}

        <ol className="list-decimal pl-5 space-y-1 text-xs text-[hsl(var(--muted-foreground))]">
          <li>
            TikTok Ads Manager → <b>Tools → Leads Center → CRM integration</b> → «Custom API with Webhooks» — yuqoridagi manzilni kiriting va «Test» ni bosing.
          </li>
          <li>
            Yoki <b>Zapier / Make</b>: «TikTok Lead Generation → New lead» → «Webhooks → POST» shu manzilga (barcha maydonlarni yuboring).
          </li>
          <li>Test lidi «Leadlar» da paydo bo‘lishini tekshiring. Bir xil lid qayta kelsa — takrorlanmaydi.</li>
        </ol>

        <div className="pt-3 border-t border-[hsl(var(--border))] space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <KeyRound className="w-4 h-4" /> Imzo siri (ixtiyoriy) {s.secretSet ? <Pill tone="green">o‘rnatilgan</Pill> : <Pill>yo‘q</Pill>}
          </div>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            TikTok webhook sozlamasida «secret» bersangiz — shu yerga kiriting: imzosiz (X-TikTok-Signature) so‘rovlar rad etiladi. Zapier orqali ulansa — bo‘sh qoldiring.
          </p>
          <div className="flex gap-2">
            <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={s.secretSet ? "••••••••  (yangisini kiriting)" : "Imzo siri"} className={inputCls} autoComplete="off" />
            <button type="button" className={btnPrimary} disabled={busy || secret.trim().length < 8} onClick={() => post({ action: "secret", secret }, "Imzo siri saqlandi")}>
              Saqlash
            </button>
            {s.secretSet && (
              <button type="button" className={btnGhost} disabled={busy} onClick={() => post({ action: "secret", secret: "" }, "Imzo siri o‘chirildi")}>
                O‘chirish
              </button>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}
