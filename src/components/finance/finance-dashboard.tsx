"use client";

import { useCallback, useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Wallet, TrendingDown, Users, PiggyBank, Plus, Trash2, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, Panel, Pill, inputCls, btnPrimary, btnGhost } from "@/components/growth/common";

interface Finance {
  month: string;
  series: { month: string; revenue: number; expenses: number; salaries: number; net: number }[];
  summary: { revenue: number; expenses: number; salaryPaid: number; salaryDue: number; net: number };
  byCategory: { key: string; label: string; amount: number }[];
  branches: { id: string; name: string; address: string; groups: number; students: number; revenue: number; expenses: number; net: number }[];
  branchList: { id: string; name: string }[];
  categories: Record<string, string>;
}

interface Expense {
  id: string;
  category: string;
  amount: number;
  date: string;
  note: string | null;
  branch: { name: string } | null;
}

export const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;
const short = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} mln` : Math.abs(n) >= 1000 ? `${Math.round(n / 1000)} ming` : String(n));
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Markaz moliyasi: tushum, xarajatlar, ustoz oyligi, sof foyda va filiallar kesimi. */
export function FinanceDashboard() {
  const toast = useStableToast();
  const [month, setMonth] = useState(thisMonth);
  const [branchId, setBranchId] = useState("");
  const [data, setData] = useState<Finance | null>(null);
  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [form, setForm] = useState({ category: "RENT", amount: "", date: new Date().toISOString().slice(0, 10), note: "", branchId: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const q = new URLSearchParams({ month, ...(branchId ? { branchId } : {}) });
    try {
      const [f, e] = await Promise.all([api<Finance>(`/api/v1/owner/finance?${q}`), api<Expense[]>(`/api/v1/owner/expenses?${q}`)]);
      setData(f);
      setExpenses(e);
    } catch (err) {
      toast.error(errText(err));
    }
  }, [month, branchId, toast]);
  useEffect(() => {
    load();
  }, [load]);

  const addExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api("/api/v1/owner/expenses", { method: "POST", json: { ...form, branchId: form.branchId || undefined } });
      toast.success("Xarajat qo‘shildi");
      setForm((f) => ({ ...f, amount: "", note: "" }));
      load();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/api/v1/owner/expenses/${id}`, { method: "DELETE" });
      load();
    } catch (err) {
      toast.error(errText(err));
    }
  };

  const s = data?.summary;
  return (
    <div className="space-y-6">
      <PageHeader title="Moliya" description="Tushum, xarajatlar, ustozlar oyligi va sof foyda">
        <div className="flex gap-2">
          {data && data.branchList.length > 0 && (
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={cn(inputCls, "w-44")} aria-label="Filial">
              <option value="">Barcha filiallar</option>
              {data.branchList.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} className={cn(inputCls, "w-40")} aria-label="Oy" />
        </div>
      </PageHeader>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard title="Tushum" value={s ? som(s.revenue) : "—"} icon={Wallet} iconColor="text-emerald-600" iconBg="bg-emerald-100 dark:bg-emerald-950/40" />
        <StatCard title="Xarajatlar" value={s ? som(s.expenses) : "—"} icon={TrendingDown} iconColor="text-rose-600" iconBg="bg-rose-100 dark:bg-rose-950/40" />
        <StatCard
          title={s && s.salaryDue > 0 ? `Oylik (to‘lanmagan ${short(s.salaryDue)})` : "Ustozlar oyligi"}
          value={s ? som(s.salaryPaid + s.salaryDue) : "—"}
          icon={Users}
          iconColor="text-sky-600"
          iconBg="bg-sky-100 dark:bg-sky-950/40"
        />
        <StatCard
          title="Sof foyda"
          value={s ? som(s.net) : "—"}
          icon={PiggyBank}
          iconColor={s && s.net < 0 ? "text-rose-600" : "text-violet-600"}
          iconBg="bg-violet-100 dark:bg-violet-950/40"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel title="So‘nggi 6 oy" className="xl:col-span-2">
          {!data ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.series} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tickFormatter={short} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} width={60} />
                  <Tooltip
                    formatter={(v, name) => [som(Number(v)), { revenue: "Tushum", expenses: "Xarajat", salaries: "Oylik", net: "Sof foyda" }[String(name)] ?? name]}
                    contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }}
                  />
                  <Legend formatter={(v) => ({ revenue: "Tushum", expenses: "Xarajat", salaries: "Oylik", net: "Sof foyda" })[String(v)] ?? v} />
                  <Bar dataKey="revenue" fill="#22A06B" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expenses" fill="#EF4F5A" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="salaries" fill="#4B86F0" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="net" fill="#7B5CF0" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="Xarajat turlari">
          {!data ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : (
            <ul className="space-y-2.5">
              {data.byCategory.map((c) => {
                const max = Math.max(1, ...data.byCategory.map((x) => x.amount));
                return (
                  <li key={c.key}>
                    <div className="flex justify-between text-sm">
                      <span>{c.label}</span>
                      <span className="font-semibold">{som(c.amount)}</span>
                    </div>
                    <div className="h-1.5 mt-1 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                      <div className="h-full rounded-full bg-rose-400" style={{ width: `${(c.amount / max) * 100}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel title="Xarajatlar" className="xl:col-span-2">
          {!expenses ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : expenses.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Bu oyda xarajat kiritilmagan</p>
          ) : (
            <ul className="divide-y divide-[hsl(var(--border))]">
              {expenses.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div>
                    <div className="font-semibold">
                      {data?.categories[e.category] ?? e.category} {e.branch && <Pill>{e.branch.name}</Pill>}
                    </div>
                    <div className="text-xs text-[hsl(var(--muted-foreground))]">
                      {fmtDate(e.date)}
                      {e.note && ` · ${e.note}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{som(e.amount)}</span>
                    <button onClick={() => remove(e.id)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 cursor-pointer" aria-label="O‘chirish">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Xarajat qo‘shish" icon={<Plus className="w-4 h-4 text-violet-500" />}>
          <form onSubmit={addExpense} className="space-y-2.5">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls} aria-label="Turi">
              {Object.entries(data?.categories ?? {}).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input type="number" min={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="Summa, so‘m" className={inputCls} required />
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} aria-label="Sana" />
            {data && data.branchList.length > 0 && (
              <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} className={inputCls} aria-label="Filial">
                <option value="">Umumiy (filialsiz)</option>
                {data.branchList.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Izoh" className={inputCls} />
            <button type="submit" disabled={saving} className={cn(btnPrimary, "w-full")}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Qo‘shish
            </button>
          </form>
        </Panel>
      </div>

      {data && data.branches.length > 0 && !branchId && (
        <Panel title="Filiallar kesimida">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-[hsl(var(--muted-foreground))] text-left">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Filial</th>
                  <th className="py-2 pr-3 font-semibold">Guruhlar</th>
                  <th className="py-2 pr-3 font-semibold">O‘quvchilar</th>
                  <th className="py-2 pr-3 font-semibold">Tushum</th>
                  <th className="py-2 pr-3 font-semibold">Xarajat</th>
                  <th className="py-2 font-semibold">Natija</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {data.branches.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 pr-3">
                      <button onClick={() => setBranchId(b.id)} className="font-semibold hover:underline cursor-pointer">
                        {b.name}
                      </button>
                      {b.address && <div className="text-xs text-[hsl(var(--muted-foreground))]">{b.address}</div>}
                    </td>
                    <td className="py-2.5 pr-3">{b.groups}</td>
                    <td className="py-2.5 pr-3">{b.students}</td>
                    <td className="py-2.5 pr-3">{som(b.revenue)}</td>
                    <td className="py-2.5 pr-3">{som(b.expenses)}</td>
                    <td className={cn("py-2.5 font-semibold", b.net < 0 ? "text-rose-600" : "text-emerald-600")}>{som(b.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {branchId && (
        <button onClick={() => setBranchId("")} className={btnGhost}>
          Barcha filiallarga qaytish
        </button>
      )}
    </div>
  );
}
