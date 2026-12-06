"use client";

import { useCallback, useEffect, useState } from "react";
import { Award, CheckCircle2, Loader2 } from "lucide-react";
import { api, btnPrimary, errText, inputCls, Panel, Pill, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

export interface KpiRow {
  operatorId: string;
  name: string;
  leads: number;
  contacted: number;
  avgResponseMin: number | null;
  slaBreaches: number;
  qualified: number;
  unqualified: number;
  converted: number;
  payments: number;
  revenue: number;
  newStudents: number;
  bonus: number;
  qaScore: number | null;
  qaCount: number;
}
const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;
const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
export const responseText = (m: number | null) => (m === null ? "—" : m < 60 ? `${m} daq.` : `${Math.floor(m / 60)} soat ${m % 60} daq.`);

/** Operatorlar KPI: lidlar, javob vaqti, SLA, sifat, o‘quvchilar, to‘lovlar va bonus. */
export function OperatorKpi() {
  const toast = useStableToast();
  const now = new Date();
  const [range, setRange] = useState({ from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) });
  const [data, setData] = useState<{ rows: KpiRow[]; bonus: { perStudent: number; percent: number } } | null>(null);
  const [rule, setRule] = useState({ perStudent: "0", percent: "0" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api<{ rows: KpiRow[]; bonus: { perStudent: number; percent: number } }>(`/api/v1/owner/operators/kpi?from=${range.from}&to=${range.to}`);
      setData(d);
      setRule({ perStudent: String(d.bonus.perStudent), percent: String(d.bonus.percent) });
    } catch (e) {
      toast.error(errText(e));
    }
  }, [range.from, range.to, toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const saveRule = async () => {
    setBusy(true);
    try {
      await api("/api/v1/owner/operators/kpi", { method: "PUT", json: { perStudent: Number(rule.perStudent), percent: Number(rule.percent) } });
      toast.success("Bonus qoidasi saqlandi");
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const total = data?.rows.reduce((a, r) => ({ leads: a.leads + r.leads, revenue: a.revenue + r.revenue, bonus: a.bonus + r.bonus, students: a.students + r.newStudents }), { leads: 0, revenue: 0, bonus: 0, students: 0 });
  return (
    <div className="space-y-6">
      <PageHeader title="Operatorlar KPI" description="Lidlar, javob tezligi, sifat, o‘quvchiga aylantirish va to‘lovlar — bonus avtomatik hisoblanadi">
        <div className="flex items-center gap-2">
          <input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={inputCls} />
          <span>—</span>
          <input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className={inputCls} />
        </div>
      </PageHeader>
      {!data ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ["Lidlar", String(total!.leads)],
              ["Yangi to‘lagan o‘quvchilar", String(total!.students)],
              ["Operatorlar olib kelgan tushum", som(total!.revenue)],
              ["Jami bonus", som(total!.bonus)],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
                <p className="text-xs text-[hsl(var(--muted-foreground))]">{k}</p>
                <p className="text-xl font-bold mt-1">{v}</p>
              </div>
            ))}
          </div>
          <Panel title="Operatorlar bo‘yicha" icon={<Award className="w-4 h-4 text-amber-500" />}>
            {data.rows.length === 0 ? (
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Faol operator yo‘q.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-[hsl(var(--muted-foreground))]">
                    <tr>
                      {["Operator", "Lidlar", "Bog‘langan", "O‘rtacha javob", "SLA buzildi", "Sifatli", "Sifatsiz", "O‘quvchi", "Yangi to‘lagan", "To‘lovlar", "Tushum", "Qo‘ng‘iroq sifati", "Bonus"].map((h) => (
                        <th key={h} className="py-2 pr-3 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.operatorId} className="border-t border-[hsl(var(--border))]">
                        <td className="py-2 pr-3 font-medium whitespace-nowrap">{r.name}</td>
                        <td className="py-2 pr-3">{r.leads}</td>
                        <td className="py-2 pr-3">
                          {r.contacted}
                          {r.leads ? <span className="text-[11px] text-[hsl(var(--muted-foreground))]"> ({Math.round((r.contacted / r.leads) * 100)}%)</span> : null}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {r.avgResponseMin === null ? "—" : <Pill tone={r.avgResponseMin <= 5 ? "green" : r.avgResponseMin <= 30 ? "amber" : "red"}>{responseText(r.avgResponseMin)}</Pill>}
                        </td>
                        <td className="py-2 pr-3">{r.slaBreaches ? <span className="text-rose-600 font-semibold">{r.slaBreaches}</span> : 0}</td>
                        <td className="py-2 pr-3 text-emerald-600">{r.qualified}</td>
                        <td className="py-2 pr-3 text-rose-600">{r.unqualified}</td>
                        <td className="py-2 pr-3">{r.converted}</td>
                        <td className="py-2 pr-3">{r.newStudents}</td>
                        <td className="py-2 pr-3">{r.payments}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{som(r.revenue)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap" title={r.qaCount ? `${r.qaCount} ta qo‘ng‘iroq baholangan` : "Baholanmagan"}>
                          {r.qaScore === null ? "—" : <Pill tone={r.qaScore >= 80 ? "green" : r.qaScore >= 50 ? "amber" : "red"}>{r.qaScore} ball</Pill>}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap font-bold">{som(r.bonus)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-3">
              Lidlar — davrda kelgan va operatorga biriktirilganlar. Javob vaqti — biriktirilgandan birinchi qo‘ng‘iroq/holat o‘zgarishigacha. To‘lovlar — to‘lov paytida «lidni
              olib kelgan operator» sifatida yozilganlari.
            </p>
          </Panel>
          <Panel title="Bonus qoidasi">
            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <label className="space-y-1">
                <span className="text-xs font-semibold">Har yangi to‘lagan o‘quvchi uchun (so‘m)</span>
                <input value={rule.perStudent} onChange={(e) => setRule({ ...rule, perStudent: e.target.value.replace(/\D/g, "") })} className={inputCls} />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-semibold">To‘lovlar summasidan foiz (0–50)</span>
                <input value={rule.percent} onChange={(e) => setRule({ ...rule, percent: e.target.value.replace(/\D/g, "") })} className={inputCls} />
              </label>
              <button className={btnPrimary} disabled={busy} onClick={saveRule}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
              </button>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

/** Operator dashboard'i: o‘zining joriy oy natijasi. */
export function MyKpiCard() {
  const [me, setMe] = useState<KpiRow | null | undefined>(undefined);
  useEffect(() => {
    api<{ me: KpiRow | null }>("/api/v1/call-center/kpi")
      .then((d) => setMe(d.me))
      .catch(() => setMe(null));
  }, []);
  if (!me) return null;
  return (
    <Panel title="Mening natijam (shu oy)" icon={<Award className="w-4 h-4 text-amber-500" />}>
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-sm">
        {[
          ["Lidlar", String(me.leads)],
          ["O‘rtacha javob", responseText(me.avgResponseMin)],
          ["O‘quvchi bo‘ldi", String(me.converted)],
          ["Tushum", som(me.revenue)],
          ["Qo‘ng‘iroq sifati", me.qaScore === null ? "—" : `${me.qaScore} ball (${me.qaCount})`],
          ["Bonus", som(me.bonus)],
        ].map(([k, v]) => (
          <div key={k} className="p-3 rounded-xl bg-[hsl(var(--muted))]/60">
            <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{k}</p>
            <p className="font-bold">{v}</p>
          </div>
        ))}
      </div>
    </Panel>
  );
}
