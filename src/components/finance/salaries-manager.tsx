"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Check, Pencil, X } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, Panel, Pill, inputCls, btnPrimary, btnGhost } from "@/components/growth/common";
import { som } from "./finance-dashboard";

type SalaryType = "FIXED" | "PER_LESSON" | "PER_STUDENT" | "PERCENT";

interface Row {
  teacherId: string;
  name: string;
  rule: { type: SalaryType; amount: number } | null;
  lessons: number;
  students: number;
  revenue: number;
  amount: number;
  paid: { amount: number; paidAt: string } | null;
}

export const SALARY_TYPES: Record<SalaryType, string> = {
  PER_LESSON: "Har dars uchun",
  PER_STUDENT: "Har o‘quvchi uchun",
  PERCENT: "Tushumdan foiz",
  FIXED: "Belgilangan oylik",
};

const ruleText = (r: Row["rule"]) =>
  !r ? "Qoida belgilanmagan" : r.type === "PERCENT" ? `${SALARY_TYPES[r.type]}: ${r.amount}%` : `${SALARY_TYPES[r.type]}: ${som(r.amount)}`;

const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Ustozlar oyligi: qoida bo‘yicha avtomatik hisob va "To‘landi" belgisi. */
export function SalariesManager() {
  const toast = useStableToast();
  const [month, setMonth] = useState(thisMonth);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ type: SalaryType; amount: string }>({ type: "PER_LESSON", amount: "" });
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows((await api<{ rows: Row[] }>(`/api/v1/owner/salaries?month=${month}`)).rows);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [month, toast]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      setEditing(null);
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const total = (rows ?? []).reduce((s, r) => s + (r.paid?.amount ?? r.amount), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Ustozlar oyligi" description="Har bir ustozning qoidasi bo‘yicha avtomatik hisoblanadi: dars, o‘quvchi yoki tushumdan foiz">
        <input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} className={cn(inputCls, "w-40")} aria-label="Oy" />
      </PageHeader>
      <Panel action={rows ? <Pill tone="violet">Jami: {som(total)}</Pill> : null}>
        {!rows ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Ustozlar yo‘q</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-[hsl(var(--muted-foreground))] text-left">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Ustoz</th>
                  <th className="py-2 pr-3 font-semibold">Qoida</th>
                  <th className="py-2 pr-3 font-semibold">Darslar</th>
                  <th className="py-2 pr-3 font-semibold">O‘quvchilar</th>
                  <th className="py-2 pr-3 font-semibold">Tushum</th>
                  <th className="py-2 pr-3 font-semibold">Oylik</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {rows.map((r) => (
                  <tr key={r.teacherId} className="align-top">
                    <td className="py-3 pr-3 font-semibold">{r.name}</td>
                    <td className="py-3 pr-3">
                      {editing === r.teacherId ? (
                        <div className="flex flex-wrap gap-1.5">
                          <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as SalaryType })} className={cn(inputCls, "h-8 w-44")} aria-label="Turi">
                            {Object.entries(SALARY_TYPES).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            value={draft.amount}
                            onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                            placeholder={draft.type === "PERCENT" ? "%" : "so‘m"}
                            className={cn(inputCls, "h-8 w-28")}
                          />
                          <button
                            onClick={() =>
                              act(r.teacherId, () => api("/api/v1/owner/salaries/rules", { method: "PUT", json: { teacherId: r.teacherId, ...draft } }), "Qoida saqlandi")
                            }
                            disabled={busy === r.teacherId || draft.amount === ""}
                            className={cn(btnPrimary, "h-8 px-2.5")}
                            aria-label="Saqlash"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button onClick={() => setEditing(null)} className={cn(btnGhost, "h-8 px-2.5")} aria-label="Bekor qilish">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setEditing(r.teacherId);
                            setDraft({ type: r.rule?.type ?? "PER_LESSON", amount: r.rule ? String(r.rule.amount) : "" });
                          }}
                          className="inline-flex items-center gap-1.5 hover:underline cursor-pointer text-left"
                        >
                          <span className={cn(!r.rule && "text-amber-600")}>{ruleText(r.rule)}</span>
                          <Pencil className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
                        </button>
                      )}
                    </td>
                    <td className="py-3 pr-3">{r.lessons}</td>
                    <td className="py-3 pr-3">{r.students}</td>
                    <td className="py-3 pr-3">{som(r.revenue)}</td>
                    <td className="py-3 pr-3 font-bold">{som(r.paid?.amount ?? r.amount)}</td>
                    <td className="py-3 text-right">
                      {r.paid ? (
                        <Pill tone="green">To‘langan {fmtDate(r.paid.paidAt)}</Pill>
                      ) : (
                        <button
                          onClick={() =>
                            act(`pay-${r.teacherId}`, () => api("/api/v1/owner/salaries/pay", { method: "POST", json: { teacherId: r.teacherId, month } }), `${r.name}ga oylik to‘landi`)
                          }
                          disabled={busy === `pay-${r.teacherId}` || r.amount <= 0}
                          className={cn(btnPrimary, "h-8")}
                        >
                          {busy === `pay-${r.teacherId}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                          To‘landi
                        </button>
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
