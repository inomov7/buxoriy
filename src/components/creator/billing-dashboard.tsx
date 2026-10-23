"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TrendingUp, TrendingDown, Plus, Pause, Play, Loader2, Download, Check, X, FileText, Wallet } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, ago, Panel, Pill, btnPrimary, btnGhost } from "@/components/growth/common";
import { som } from "./centers-dashboard";

interface Billing {
  series: { month: string; mrr: number; activeCenters: number; revenue: number; newCenters: number; churned: number }[];
  changes: {
    id: string;
    centerId: string;
    centerName: string;
    type: "CREATED" | "UPGRADE" | "DOWNGRADE" | "SUSPENDED" | "ACTIVATED";
    fromPlan: string | null;
    toPlan: string | null;
    fromPrice: number | null;
    toPrice: number | null;
    createdAt: string;
  }[];
  invoices: {
    id: string;
    centerId: string;
    centerName: string;
    centerCode: string;
    period: string;
    amount: number;
    status: "UNPAID" | "PAID" | "VOID";
    overdue: boolean;
    dueDate: string;
    paidAt: string | null;
    method: string | null;
  }[];
  unpaidTotal: number;
}

const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} mln` : n >= 1000 ? `${Math.round(n / 1000)} ming` : String(n));

const CHANGE = {
  CREATED: { label: "Yangi markaz", tone: "violet", icon: Plus },
  UPGRADE: { label: "Tarifni oshirdi", tone: "green", icon: TrendingUp },
  DOWNGRADE: { label: "Tarifni pasaytirdi", tone: "amber", icon: TrendingDown },
  SUSPENDED: { label: "Ketdi / to‘xtatildi", tone: "red", icon: Pause },
  ACTIVATED: { label: "Qaytdi", tone: "sky", icon: Play },
} as const;

/** Creator: platforma daromadi — MRR grafigi, markazlar harakati va ijara fakturalari. */
export function BillingDashboard() {
  const toast = useStableToast();
  const [data, setData] = useState<Billing | null>(null);
  const [filter, setFilter] = useState<"UNPAID" | "ALL">("UNPAID");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Billing>("/api/v1/creator/billing"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const last = data?.series.at(-1);
  const prev = data?.series.at(-2);
  const growth = last && prev && prev.mrr ? Math.round(((last.mrr - prev.mrr) / prev.mrr) * 100) : undefined;
  const invoices = (data?.invoices ?? []).filter((i) => (filter === "UNPAID" ? i.status === "UNPAID" : true));

  return (
    <div className="space-y-6">
      <PageHeader title="Platforma moliyasi" description="Oylik ijara tushumi (MRR), markazlar harakati va hisob-fakturalar">
        <button
          onClick={() => act("gen", () => api("/api/v1/creator/billing", { method: "POST" }), "Joriy oy fakturalari tayyor")}
          disabled={busy === "gen"}
          className={btnPrimary}
        >
          {busy === "gen" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
          Oy fakturalarini yaratish
        </button>
      </PageHeader>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard title="MRR (oylik tushum)" value={last ? som(last.mrr) : "—"} change={growth} changeLabel="o‘tgan oyga" icon={Wallet} />
        <StatCard title="Shu oy to‘langan" value={last ? som(last.revenue) : "—"} icon={Check} iconColor="text-emerald-600" iconBg="bg-emerald-100 dark:bg-emerald-950/40" />
        <StatCard title="To‘lanmagan fakturalar" value={data ? som(data.unpaidTotal) : "—"} icon={FileText} iconColor="text-amber-600" iconBg="bg-amber-100 dark:bg-amber-950/40" />
        <StatCard title="Faol markazlar" value={last ? last.activeCenters : "—"} icon={TrendingUp} iconColor="text-sky-600" iconBg="bg-sky-100 dark:bg-sky-950/40" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel title="MRR va tushum — 12 oy" className="xl:col-span-2">
          {!data ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tickFormatter={short} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} width={60} />
                  <Tooltip
                    formatter={(v, name) => [som(Number(v)), name === "mrr" ? "MRR" : "To‘langan"]}
                    contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }}
                  />
                  <Legend formatter={(v) => (v === "mrr" ? "MRR" : "To‘langan")} />
                  <Bar dataKey="revenue" fill="#A9E5C8" radius={[6, 6, 0, 0]} />
                  <Line type="monotone" dataKey="mrr" stroke="#7B5CF0" strokeWidth={3} dot={{ r: 3 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="Markazlar harakati">
          {!data ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : data.changes.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali hodisa yo‘q</p>
          ) : (
            <ul className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {data.changes.map((c) => {
                const meta = CHANGE[c.type];
                return (
                  <li key={c.id} className="flex items-start gap-3">
                    <span className="mt-0.5">
                      <meta.icon className="w-4 h-4" />
                    </span>
                    <div className="flex-1 min-w-0">
                      <Link href={`/creator/centers/${c.centerId}`} className="font-semibold text-sm hover:underline truncate block">
                        {c.centerName}
                      </Link>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <Pill tone={meta.tone}>{meta.label}</Pill>
                        {(c.type === "UPGRADE" || c.type === "DOWNGRADE") && (
                          <span className="text-xs text-[hsl(var(--muted-foreground))]">
                            {som(c.fromPrice ?? 0)} → {som(c.toPrice ?? 0)}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">{ago(c.createdAt)}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Panel
        title="Hisob-fakturalar"
        action={
          <div className="flex gap-1.5">
            {(["UNPAID", "ALL"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(btnGhost, "h-8", filter === f && "bg-[hsl(var(--muted))]")}
              >
                {f === "UNPAID" ? "To‘lanmagan" : "Hammasi"}
              </button>
            ))}
          </div>
        }
      >
        {!data ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : invoices.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Fakturalar yo‘q</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-[hsl(var(--muted-foreground))] text-left">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Markaz</th>
                  <th className="py-2 pr-3 font-semibold">Davr</th>
                  <th className="py-2 pr-3 font-semibold">Summa</th>
                  <th className="py-2 pr-3 font-semibold">Holat</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2.5 pr-3">
                      <Link href={`/creator/centers/${i.centerId}`} className="font-semibold hover:underline">
                        {i.centerName}
                      </Link>
                      <div className="text-xs font-mono text-[hsl(var(--muted-foreground))]">{i.centerCode}</div>
                    </td>
                    <td className="py-2.5 pr-3">{i.period}</td>
                    <td className="py-2.5 pr-3 font-semibold">{som(i.amount)}</td>
                    <td className="py-2.5 pr-3">
                      {i.status === "PAID" ? (
                        <Pill tone="green">To‘langan {i.paidAt ? fmtDate(i.paidAt) : ""}</Pill>
                      ) : i.status === "VOID" ? (
                        <Pill>Bekor qilingan</Pill>
                      ) : (
                        <Pill tone={i.overdue ? "red" : "amber"}>{i.overdue ? "Muddati o‘tgan" : `${fmtDate(i.dueDate)} gacha`}</Pill>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex gap-1.5">
                        {i.status === "UNPAID" && (
                          <>
                            <button
                              onClick={() =>
                                act(i.id, () => api(`/api/v1/creator/invoices/${i.id}`, { method: "PATCH", json: { action: "pay" } }), "To‘landi — muddat uzaytirildi")
                              }
                              disabled={busy === i.id}
                              className={cn(btnPrimary, "h-8 px-2.5")}
                            >
                              <Check className="w-4 h-4" />
                              To‘landi
                            </button>
                            <button
                              onClick={() => act(i.id, () => api(`/api/v1/creator/invoices/${i.id}`, { method: "PATCH", json: { action: "void" } }), "Bekor qilindi")}
                              disabled={busy === i.id}
                              className={cn(btnGhost, "h-8 px-2.5")}
                              aria-label="Bekor qilish"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        <a href={`/api/v1/creator/invoices/${i.id}/pdf`} target="_blank" rel="noreferrer" className={cn(btnGhost, "h-8 px-2.5")} aria-label="PDF">
                          <Download className="w-4 h-4" />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
