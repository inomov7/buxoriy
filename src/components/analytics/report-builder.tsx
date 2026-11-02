"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet, Loader2, Play } from "lucide-react";
import { api, errText, Panel, btnGhost, btnPrimary, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

const TYPES = [
  ["revenue", "Tushum"],
  ["attendance", "Davomat"],
  ["leads", "Lidlar"],
  ["students", "O‘quvchilar"],
  ["debts", "Qarzdorlar"],
] as const;

interface Report {
  title: string;
  period: string;
  total: number;
  columns: { key: string; label: string; money?: boolean }[];
  rows: Record<string, string | number | null>[];
  summary: { label: string; value: string | number }[];
}
type Opt = { id: string; name: string };

const today = () => new Date().toISOString().slice(0, 10);
const fmt = (v: string | number | null, money?: boolean) => (v === null || v === "" ? "—" : money && typeof v === "number" ? `${v.toLocaleString("ru-RU")} so‘m` : String(v));

/** Hisobot konstruktori: turi, davri va filtrlarini tanlab ko‘rish yoki Excel’ga yuklab olish. */
export function ReportBuilder() {
  const toast = useStableToast();
  const [q, setQ] = useState({ type: "revenue", from: `${today().slice(0, 8)}01`, to: today(), courseId: "", branchId: "", teacherId: "" });
  const [opts, setOpts] = useState<{ courses: Opt[]; teachers: Opt[]; branches: Opt[] }>({ courses: [], teachers: [], branches: [] });
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      api<{ id: string; name: string }[]>("/api/v1/owner/courses").catch(() => []),
      api<{ id: string; fullName: string }[]>("/api/v1/owner/teachers").catch(() => []),
      api<{ id: string; name: string }[]>("/api/v1/owner/branches").catch(() => []),
    ]).then(([c, t, b]) =>
      setOpts({ courses: c.map((x) => ({ id: x.id, name: x.name })), teachers: t.map((x) => ({ id: x.id, name: x.fullName })), branches: Array.isArray(b) ? b.map((x) => ({ id: x.id, name: x.name })) : [] })
    );
  }, []);

  const qs = (extra = "") => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v));
    return `/api/v1/owner/reports?${p.toString()}${extra}`;
  };
  const run = async () => {
    setBusy(true);
    try {
      setReport(await api<Report>(qs()));
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const select = (key: "courseId" | "branchId" | "teacherId", label: string, list: Opt[]) =>
    list.length > 0 && (
      <label className="text-xs font-medium">
        {label}
        <select value={q[key]} onChange={(e) => setQ({ ...q, [key]: e.target.value })} className={inputCls}>
          <option value="">Hammasi</option>
          {list.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
    );

  return (
    <div className="space-y-6">
      <PageHeader title="Hisobotlar" description="Kerakli hisobotni tanlang, ko‘ring va Excel’ga yuklab oling" />
      <Panel>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
          <label className="text-xs font-medium">
            Hisobot
            <select value={q.type} onChange={(e) => setQ({ ...q, type: e.target.value })} className={inputCls}>
              {TYPES.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {q.type !== "debts" && (
            <>
              <label className="text-xs font-medium">
                Dan
                <input type="date" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} className={inputCls} />
              </label>
              <label className="text-xs font-medium">
                Gacha
                <input type="date" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} className={inputCls} />
              </label>
            </>
          )}
          {select("courseId", "Kurs", opts.courses)}
          {q.type !== "leads" && select("teacherId", "Ustoz", opts.teachers)}
          {q.type !== "leads" && select("branchId", "Filial", opts.branches)}
        </div>
        <div className="flex gap-2 mt-4">
          <button onClick={run} disabled={busy} className={btnPrimary}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Ko‘rish
          </button>
          <a href={qs("&format=xlsx")} className={btnGhost}>
            <FileSpreadsheet className="w-4 h-4" /> Excel
          </a>
        </div>
      </Panel>

      {report && (
        <Panel title={`${report.title} · ${report.period}`}>
          <div className="flex flex-wrap gap-3 mb-4">
            {report.summary.map((s) => (
              <div key={s.label} className="rounded-xl bg-[hsl(var(--muted))] px-3 py-2">
                <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{s.label}</p>
                <p className="font-semibold">{typeof s.value === "number" && s.value > 9999 ? `${s.value.toLocaleString("ru-RU")} so‘m` : s.value}</p>
              </div>
            ))}
          </div>
          {report.rows.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Ma’lumot topilmadi.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-[hsl(var(--muted-foreground))]">
                  <tr>
                    {report.columns.map((c) => (
                      <th key={c.key} className="py-2 pr-3 font-medium whitespace-nowrap">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((r, i) => (
                    <tr key={i} className="border-t border-[hsl(var(--border))]">
                      {report.columns.map((c) => (
                        <td key={c.key} className="py-1.5 pr-3 whitespace-nowrap">
                          {fmt(r[c.key], c.money)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {report.total > report.rows.length && (
                <p className="text-xs text-[hsl(var(--muted-foreground))] mt-2">
                  {report.rows.length} / {report.total} qator ko‘rsatildi — to‘liq ro‘yxat Excel faylda.
                </p>
              )}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
