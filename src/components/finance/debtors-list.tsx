"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import { AlertTriangle, BellRing, Loader2, MessageSquare, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, fmtDate, Panel, Pill, btnPrimary, btnGhost, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface Debtor {
  studentId: string;
  name: string;
  phone: string;
  parentPhone: string | null;
  courseId: string;
  course: string;
  group: string;
  endDate: string | null;
  daysOverdue: number;
  amount: number;
}

const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;

/** Qarzdorlar: abonementi tugagan yoki to‘lamagan o‘quvchilar, eslatma (ilova + Telegram, ixtiyoriy SMS). */
export function DebtorsList({ paymentsHref }: { paymentsHref: string | null }) {
  const toast = useStableToast();
  const [data, setData] = useState<{ total: number; debtors: Debtor[] } | null>(null);
  const [q, setQ] = usePersistentState("debtors:q", "");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sms, setSms] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/v1/owner/debtors"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data?.debtors ?? []).filter((d) => !term || d.name.toLowerCase().includes(term) || d.phone.includes(term) || d.group.toLowerCase().includes(term));
  }, [data, q]);

  const remind = async (ids: string[] | null) => {
    setBusy(true);
    try {
      const r = await api<{ sent: number; skipped: number; sms: number }>("/api/v1/owner/debtors", {
        method: "POST",
        json: { studentIds: ids ?? undefined, sms },
      });
      toast.success(`Eslatma yuborildi: ${r.sent} ta${r.sms ? `, SMS: ${r.sms}` : ""}${r.skipped ? ` (${r.skipped} tasiga bugun yuborilgan)` : ""}`);
      setPicked(new Set());
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="space-y-6">
      <PageHeader title="Qarzdorlar" description="Faol guruhdagi, abonementi tugagan yoki hali to‘lamagan o‘quvchilar (muzlatilganlar hisobga olinmaydi)" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Qarzdorlar</p>
          <p className="text-2xl font-bold">{data?.debtors.length ?? "—"}</p>
        </div>
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Kutilayotgan summa (1 oylik)</p>
          <p className="text-2xl font-bold">{data ? som(data.total) : "—"}</p>
        </div>
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
          <p className="text-xs text-[hsl(var(--muted-foreground))]">30 kundan ortiq</p>
          <p className="text-2xl font-bold text-rose-600">{data ? data.debtors.filter((d) => d.daysOverdue > 30).length : "—"}</p>
        </div>
      </div>

      <Panel>
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism, telefon yoki guruh" className={cn(inputCls, "pl-9 w-60")} />
          </div>
          <label className="inline-flex items-center gap-2 text-sm ml-auto">
            <input type="checkbox" checked={sms} onChange={(e) => setSms(e.target.checked)} /> SMS ham yuborish
          </label>
          <button disabled={busy || picked.size === 0} onClick={() => remind([...picked])} className={btnGhost}>
            <MessageSquare className="w-4 h-4" /> Tanlanganlarga ({picked.size})
          </button>
          <button disabled={busy || !rows.length} onClick={() => confirm(`${data?.debtors.length} ta qarzdorga eslatma yuborilsinmi?`) && remind(null)} className={btnPrimary}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />} Hammasiga eslatma
          </button>
        </div>
        {!data ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-[hsl(var(--muted-foreground))]">Qarzdor yo‘q 🎉</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
                  <th className="py-2 pr-2 w-8">
                    <input
                      type="checkbox"
                      aria-label="Hammasini tanlash"
                      checked={picked.size === rows.length}
                      onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((r) => r.studentId)) : new Set())}
                    />
                  </th>
                  <th className="py-2 pr-3 font-medium">O‘quvchi</th>
                  <th className="py-2 pr-3 font-medium">Kurs / guruh</th>
                  <th className="py-2 pr-3 font-medium">Abonement</th>
                  <th className="py-2 pr-3 font-medium text-right">Summa</th>
                  <th className="py-2 font-medium"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {rows.map((d) => (
                  <tr key={`${d.studentId}:${d.courseId}`}>
                    <td className="py-3 pr-2">
                      <input type="checkbox" checked={picked.has(d.studentId)} onChange={() => toggle(d.studentId)} aria-label={d.name} />
                    </td>
                    <td className="py-3 pr-3">
                      <p className="font-medium">{d.name}</p>
                      <p className="text-xs font-mono">
                        <a href={`tel:${d.phone}`} className="hover:underline">{d.phone}</a>
                        {d.parentPhone && (
                          <>
                            {" · ota-ona "}
                            <a href={`tel:${d.parentPhone}`} className="hover:underline">{d.parentPhone}</a>
                          </>
                        )}
                      </p>
                    </td>
                    <td className="py-3 pr-3">
                      <p>{d.course}</p>
                      <p className="text-xs text-[hsl(var(--muted-foreground))]">{d.group}</p>
                    </td>
                    <td className="py-3 pr-3">
                      {d.endDate ? <span className="text-xs">{fmtDate(d.endDate)} tugagan</span> : <span className="text-xs">To‘lov qilinmagan</span>}
                      <div className="mt-1">
                        <Pill tone={d.daysOverdue > 30 ? "red" : d.daysOverdue > 7 ? "amber" : "muted"}>
                          {d.daysOverdue > 30 && <AlertTriangle className="w-3 h-3 mr-1" />}
                          {d.daysOverdue} kun
                        </Pill>
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-semibold">{som(d.amount)}</td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button onClick={() => remind([d.studentId])} disabled={busy} className="text-xs text-[hsl(var(--primary))] hover:underline mr-3">
                        Eslatish
                      </button>
                      {paymentsHref && (
                        <a href={paymentsHref} className="text-xs text-[hsl(var(--primary))] hover:underline">
                          To‘lov
                        </a>
                      )}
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
