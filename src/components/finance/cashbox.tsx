"use client";

import { useCallback, useEffect, useState } from "react";
import { Wallet, Loader2, Lock, Unlock } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, fmtDate, Panel, Pill, btnPrimary, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface Totals {
  byMethod: { method: string; amount: number; count: number }[];
  total: number;
  cash: number;
  refundedCash: number;
  expectedCash: number;
}
interface Shift {
  id: string;
  openedAt: string;
  openedBy: string | null;
  openingCash: number;
  closedAt: string | null;
  closedBy?: string | null;
  countedCash: number | null;
  expectedCash: number | null;
  difference?: number | null;
  note: string | null;
  totals?: Totals;
}

const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;
const METHOD: Record<string, string> = { CASH: "Naqd", CLICK: "Click", PAYME: "Payme", BANK_CARD: "Karta", OTHER: "Boshqa" };

/** Kassa smenasi: ochish (boshlang‘ich naqd), jonli tushum, yopish (sanalgan naqd va farq). */
export function Cashbox() {
  const toast = useStableToast();
  const [data, setData] = useState<{ current: Shift | null; history: Shift[] } | null>(null);
  const [opening, setOpening] = useState("0");
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/v1/owner/cashbox"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (body: Record<string, unknown>, done: (r: { difference?: number }) => string) => {
    setBusy(true);
    try {
      const r = await api<{ difference?: number }>("/api/v1/owner/cashbox", { method: "POST", json: body });
      toast.success(done(r));
      setCounted("");
      setNote("");
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const cur = data?.current;
  const diff = cur?.totals && counted !== "" ? Number(counted) - cur.totals.expectedCash : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Kassa" description="Smena: kun boshida ochiladi, oxirida kassadagi naqd sanalib yopiladi — kamomad yoki ortiqcha darhol ko‘rinadi" />
      {!data ? (
        <Loader2 className="w-6 h-6 animate-spin" />
      ) : !cur ? (
        <Panel title="Smena yopiq" icon={<Lock className="w-4 h-4 text-[hsl(var(--muted-foreground))]" />}>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium">
              Kassadagi boshlang‘ich naqd
              <input value={opening} onChange={(e) => setOpening(e.target.value.replace(/\D/g, ""))} className={cn(inputCls, "w-48")} />
            </label>
            <button disabled={busy} onClick={() => act({ action: "open", openingCash: Number(opening) || 0 }, () => "Smena ochildi")} className={btnPrimary}>
              <Unlock className="w-4 h-4" /> Smenani ochish
            </button>
          </div>
        </Panel>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6">
          <Panel title="Ochiq smena" icon={<Wallet className="w-4 h-4 text-emerald-500" />} action={<Pill tone="green">{fmtDate(cur.openedAt, true)} dan · {cur.openedBy}</Pill>}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <Stat label="Boshlang‘ich naqd" value={som(cur.openingCash)} />
              <Stat label="Jami tushum" value={som(cur.totals?.total ?? 0)} />
              <Stat label="Naqd qaytarilgan" value={som(cur.totals?.refundedCash ?? 0)} />
              <Stat label="Kassada bo‘lishi kerak" value={som(cur.totals?.expectedCash ?? 0)} strong />
            </div>
            <div className="divide-y divide-[hsl(var(--border))]">
              {(cur.totals?.byMethod ?? []).map((m) => (
                <div key={m.method} className="py-2 flex justify-between text-sm">
                  <span>
                    {METHOD[m.method] ?? m.method} <span className="text-[hsl(var(--muted-foreground))]">({m.count} ta)</span>
                  </span>
                  <span className="font-mono font-semibold">{som(m.amount)}</span>
                </div>
              ))}
              {!cur.totals?.byMethod.length && <p className="py-3 text-sm text-[hsl(var(--muted-foreground))]">Smenada hali to‘lov yo‘q</p>}
            </div>
          </Panel>
          <Panel title="Smenani yopish" icon={<Lock className="w-4 h-4 text-rose-500" />}>
            <div className="space-y-3">
              <label className="block text-xs font-medium">
                Kassadagi naqd (sanab kiriting)
                <input value={counted} onChange={(e) => setCounted(e.target.value.replace(/\D/g, ""))} className={inputCls} />
              </label>
              {diff !== null && (
                <p className={cn("text-sm font-semibold", diff === 0 ? "text-emerald-600" : diff < 0 ? "text-rose-600" : "text-amber-600")}>
                  {diff === 0 ? "Farq yo‘q ✓" : diff < 0 ? `Kamomad: ${som(-diff)}` : `Ortiqcha: ${som(diff)}`}
                </p>
              )}
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh (farq sababi)" className={inputCls} />
              <button
                disabled={busy || counted === ""}
                onClick={() => act({ action: "close", countedCash: Number(counted), note }, (r) => (r.difference ? `Smena yopildi, farq: ${som(r.difference)}` : "Smena yopildi, farq yo‘q"))}
                className={cn(btnPrimary, "w-full justify-center")}
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Yopish
              </button>
            </div>
          </Panel>
        </div>
      )}

      <Panel title="Oldingi smenalar">
        {!data?.history.length ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali yopilgan smena yo‘q</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
                  <th className="py-2 pr-3 font-medium">Smena</th>
                  <th className="py-2 pr-3 font-medium">Kassir</th>
                  <th className="py-2 pr-3 font-medium text-right">Kutilgan</th>
                  <th className="py-2 pr-3 font-medium text-right">Sanalgan</th>
                  <th className="py-2 font-medium text-right">Farq</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {data.history.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 pr-3">
                      {fmtDate(s.openedAt, true)} — {s.closedAt ? fmtDate(s.closedAt, true) : ""}
                      {s.note && <p className="text-xs text-[hsl(var(--muted-foreground))]">{s.note}</p>}
                    </td>
                    <td className="py-2 pr-3">{s.closedBy ?? s.openedBy}</td>
                    <td className="py-2 pr-3 text-right font-mono">{s.expectedCash !== null ? som(s.expectedCash) : "—"}</td>
                    <td className="py-2 pr-3 text-right font-mono">{s.countedCash !== null ? som(s.countedCash) : "—"}</td>
                    <td className={cn("py-2 text-right font-mono font-semibold", !s.difference ? "text-emerald-600" : s.difference < 0 ? "text-rose-600" : "text-amber-600")}>
                      {s.difference ? som(s.difference) : "0"}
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

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-[hsl(var(--muted))] p-3">
      <p className="text-xs text-[hsl(var(--muted-foreground))]">{label}</p>
      <p className={cn("font-mono", strong ? "text-lg font-bold" : "font-semibold")}>{value}</p>
    </div>
  );
}
