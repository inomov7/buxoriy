"use client";

import { useEffect, useState } from "react";
import { Megaphone, Loader2, Trash2 } from "lucide-react";
import { api, errText, Panel, Pill, btnPrimary, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

const SOURCE: Record<string, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
  TELEGRAM: "Telegram",
  PHONE: "Telefon",
  WEBSITE: "Sayt",
  ADVERTISEMENT: "Reklama",
  REFERRAL: "Tavsiya",
  OTHER: "Boshqa",
};
const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

interface Row {
  source: string;
  spend: number;
  autoSpend?: number;
  leads: number;
  qualified: number;
  unqualified: number;
  converted: number;
  conversion: number;
  revenue: number;
  cpl: number | null;
  cac: number | null;
  roi: number | null;
}
interface CampaignRow {
  name: string;
  platforms: string[];
  leads: number;
  qualified: number;
  unqualified: number;
  unrated: number;
  qualityRate: number | null;
  converted: number;
  revenue: number;
  spend: number;
  cpl: number | null;
  costPerQualified: number | null;
  cac: number | null;
  roi: number | null;
  topReasons: { reason: string; count: number }[];
}
const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", messenger: "Messenger", whatsapp: "WhatsApp" };

interface Report {
  from: string;
  to: string;
  rows: Row[];
  total: { spend: number; leads: number; converted: number; revenue: number };
  spend: { id: string; month: string; source: string; amount: number; note: string | null }[];
}

/** Marketing: har manbaga sarflangan pul nechta lid va o‘quvchi olib keldi (CPL, CAC, ROI). */
export function MarketingReport() {
  const toast = useStableToast();
  const now = new Date();
  const [range, setRange] = useState({ from: monthKey(new Date(now.getFullYear(), now.getMonth() - 2, 1)), to: monthKey(now) });
  const [data, setData] = useState<Report | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignRow[] | null>(null);
  const [form, setForm] = useState({ month: monthKey(now), source: "INSTAGRAM", amount: "", note: "" });
  const [busy, setBusy] = useState(false);

  const [reload, setReload] = useState(0);
  const load = () => setReload((n) => n + 1);
  useEffect(() => {
    api<Report>(`/api/v1/owner/marketing?from=${range.from}&to=${range.to}`)
      .then(setData)
      .catch((e) => toast.error(errText(e)));
    api<{ rows: CampaignRow[] }>(`/api/v1/owner/marketing/campaigns?from=${range.from}&to=${range.to}`)
      .then((r) => setCampaigns(r.rows))
      .catch(() => setCampaigns([]));
  }, [range.from, range.to, reload, toast]);

  const save = async (body: { month: string; source: string; amount: number; note?: string }) => {
    setBusy(true);
    try {
      await api("/api/v1/owner/marketing", { method: "PUT", json: body });
      toast.success(body.amount ? "Xarajat saqlandi" : "Xarajat o‘chirildi");
      setForm((f) => ({ ...f, amount: "", note: "" }));
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Marketing" description="Reklama xarajati qaysi manbadan qancha lid, o‘quvchi va tushum olib keldi">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <input type="month" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={`${inputCls} min-w-0 flex-1 sm:w-40`} />
          <span>—</span>
          <input type="month" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className={`${inputCls} min-w-0 flex-1 sm:w-40`} />
        </div>
      </PageHeader>

      {!data ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ["Xarajat", som(data.total.spend)],
              ["Lidlar", String(data.total.leads)],
              ["O‘quvchiga aylandi", `${data.total.converted}${data.total.leads ? ` (${Math.round((data.total.converted / data.total.leads) * 100)}%)` : ""}`],
              ["Ulardan tushum", som(data.total.revenue)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
                <p className="text-xs text-[hsl(var(--muted-foreground))]">{k}</p>
                <p className="text-xl font-bold mt-1">{v}</p>
              </div>
            ))}
          </div>

          <Panel title="Manbalar bo‘yicha" icon={<Megaphone className="w-4 h-4" />}>
            {data.rows.length === 0 ? (
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Bu davrda lid ham, xarajat ham yo‘q.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-[hsl(var(--muted-foreground))]">
                    <tr>
                      {["Manba", "Xarajat", "Lidlar", "Sifatli", "Sifatsiz", "O‘quvchi", "Konversiya", "Tushum", "1 lid narxi", "1 o‘quvchi narxi", "ROI"].map((h) => (
                        <th key={h} className="py-2 pr-3 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.source} className="border-t border-[hsl(var(--border))]">
                        <td className="py-2 pr-3 font-medium">{SOURCE[r.source] ?? r.source}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {som(r.spend)}
                          {r.autoSpend ? <span className="block text-[10px] text-[hsl(var(--muted-foreground))]">Meta’dan: {som(r.autoSpend)}</span> : null}
                        </td>
                        <td className="py-2 pr-3">{r.leads}</td>
                        <td className="py-2 pr-3 text-emerald-600">{r.qualified}</td>
                        <td className="py-2 pr-3 text-rose-600">{r.unqualified}</td>
                        <td className="py-2 pr-3">{r.converted}</td>
                        <td className="py-2 pr-3">{r.conversion}%</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{som(r.revenue)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{r.cpl === null ? "—" : som(r.cpl)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{r.cac === null ? "—" : som(r.cac)}</td>
                        <td className="py-2 pr-3">{r.roi === null ? "—" : <Pill tone={r.roi >= 0 ? "green" : "red"}>{r.roi}%</Pill>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-3">
              Tushum — shu davrda kelgan lidlardan o‘quvchi bo‘lganlarning barcha to‘lovlari. Instagram/Facebook lidlari: Integratsiyalar bo‘limi.
            </p>
          </Panel>

          <Panel title="Reklama kampaniyalari bo‘yicha lid sifati" icon={<Megaphone className="w-4 h-4 text-pink-500" />}>
            {!campaigns ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : campaigns.length === 0 ? (
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Bu davrda reklamadan (Instagram/Facebook yoki webhook) lid kelmagan.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-[hsl(var(--muted-foreground))]">
                    <tr>
                      {["Kampaniya", "Xarajat", "Lidlar", "Sifatli", "Sifatsiz", "Sifat %", "1 lid", "1 sifatli lid", "O‘quvchi", "1 o‘quvchi", "Tushum", "ROI", "Sifatsiz sabablari"].map((h) => (
                        <th key={h} className="py-2 pr-3 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.map((c) => (
                      <tr key={c.name} className="border-t border-[hsl(var(--border))] align-top">
                        <td className="py-2 pr-3">
                          <p className="font-medium">{c.name}</p>
                          {c.platforms.length > 0 && <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{c.platforms.map((p) => PLATFORM[p] ?? p).join(", ")}</p>}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">{c.spend ? som(c.spend) : "—"}</td>
                        <td className="py-2 pr-3">{c.leads}</td>
                        <td className="py-2 pr-3 text-emerald-600">{c.qualified}</td>
                        <td className="py-2 pr-3 text-rose-600">{c.unqualified}</td>
                        <td className="py-2 pr-3">{c.qualityRate === null ? "—" : <Pill tone={c.qualityRate >= 50 ? "green" : c.qualityRate >= 25 ? "amber" : "red"}>{c.qualityRate}%</Pill>}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{c.cpl === null ? "—" : som(c.cpl)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{c.costPerQualified === null ? "—" : som(c.costPerQualified)}</td>
                        <td className="py-2 pr-3">{c.converted}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{c.cac === null ? "—" : som(c.cac)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{som(c.revenue)}</td>
                        <td className="py-2 pr-3">{c.roi === null ? "—" : <Pill tone={c.roi >= 0 ? "green" : "red"}>{c.roi}%</Pill>}</td>
                        <td className="py-2 pr-3 text-xs text-[hsl(var(--muted-foreground))]">{c.topReasons.map((r) => `${r.reason} (${r.count})`).join(", ") || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-3">
              Sifat % — operator baholagan lidlar ichida sifatlilar ulushi. O‘quvchiga aylangan yoki to‘lov qilgan lid avtomatik sifatli hisoblanadi. Xarajat — Meta reklama
              hisobidan avtomatik (Sozlamalar → API havolalari va kalitlar → Reklama hisobi).
            </p>
          </Panel>

          <Panel title="Oylik reklama xarajatlari">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save({ month: form.month, source: form.source, amount: Number(form.amount.replace(/\D/g, "")) || 0, note: form.note });
              }}
              className="grid grid-cols-1 sm:grid-cols-[150px_160px_1fr_1fr_auto] gap-2 mb-4"
            >
              <input type="month" required value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} className={inputCls} />
              <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className={inputCls}>
                {Object.entries(SOURCE).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="Summa, so‘m" inputMode="numeric" className={inputCls} />
              <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Izoh (ixtiyoriy)" className={inputCls} />
              <button disabled={busy} className={btnPrimary}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
              </button>
            </form>
            {data.spend.length === 0 ? (
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Xarajat kiritilmagan.</p>
            ) : (
              <div className="divide-y divide-[hsl(var(--border))]">
                {data.spend.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-2 text-sm">
                    <span>
                      <span className="font-medium">{s.month}</span> · {SOURCE[s.source] ?? s.source}
                      {s.note && <span className="text-[hsl(var(--muted-foreground))]"> — {s.note}</span>}
                    </span>
                    <span className="flex items-center gap-2">
                      {som(s.amount)}
                      <button onClick={() => save({ month: s.month, source: s.source, amount: 0 })} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10" aria-label="O‘chirish">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
