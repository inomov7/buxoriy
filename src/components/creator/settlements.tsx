"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, ChevronDown, ChevronRight, HandCoins, Loader2, Percent, Scale, Send, Wallet } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, Panel, Pill, inputCls, btnPrimary, btnGhost } from "@/components/growth/common";

export const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const monthStart = () => {
  const d = new Date();
  return iso(new Date(d.getFullYear(), d.getMonth(), 1));
};
export const today = () => iso(new Date());

interface Row {
  centerId: string;
  centerName: string;
  centerCode: string;
  commissionPercent: number;
  customCommission: boolean;
  collected: number;
  refunds: number;
  net: number;
  commission: number;
  owed: number;
  paidOut: number;
  payments: number;
  balance: number;
}
interface Payout {
  id: string;
  centerId?: string;
  centerName?: string;
  amount: number;
  paidAt: string;
  note: string | null;
}
export interface OnlinePayment {
  orderNumber: number;
  date: string | null;
  student: string;
  course: string;
  provider: "CLICK" | "PAYME";
  amount: number;
  commissionPercent: number | null;
  refunded: boolean;
  refundedAt: string | null;
}
interface Data {
  globalCommissionPercent: number;
  rows: Row[];
  totals: Omit<Row, "centerId" | "centerName" | "centerCode" | "commissionPercent" | "customCommission" | "payments">;
  payouts: Payout[];
}

/** Davr tanlash (ikkala panelda ham ishlatiladi). */
export function PeriodPicker({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <input type="date" className={cn(inputCls, "w-40")} value={from} max={to} onChange={(e) => onChange(e.target.value, to)} />
      <span className="text-[hsl(var(--muted-foreground))]">—</span>
      <input type="date" className={cn(inputCls, "w-40")} value={to} min={from} onChange={(e) => onChange(from, e.target.value)} />
    </div>
  );
}

export function OnlinePaymentsTable({ payments }: { payments: OnlinePayment[] }) {
  if (!payments.length) return <p className="text-sm text-[hsl(var(--muted-foreground))]">Bu davrda onlayn to‘lov yo‘q</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-[hsl(var(--muted-foreground))]">
          <tr>
            <th className="py-2 pr-3 font-medium">Sana</th>
            <th className="py-2 pr-3 font-medium">Buyurtma</th>
            <th className="py-2 pr-3 font-medium">O‘quvchi</th>
            <th className="py-2 pr-3 font-medium">Kurs</th>
            <th className="py-2 pr-3 font-medium">Usul</th>
            <th className="py-2 pr-3 font-medium text-right">Summa</th>
            <th className="py-2 font-medium">Holat</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.orderNumber} className="border-t border-[hsl(var(--border))]">
              <td className="py-2 pr-3 whitespace-nowrap">{p.date ? fmtDate(p.date, true) : "—"}</td>
              <td className="py-2 pr-3">#{p.orderNumber}</td>
              <td className="py-2 pr-3">{p.student}</td>
              <td className="py-2 pr-3">{p.course}</td>
              <td className="py-2 pr-3">{p.provider === "PAYME" ? "Payme" : "Click"}</td>
              <td className="py-2 pr-3 text-right whitespace-nowrap">{som(p.amount)}</td>
              <td className="py-2">
                {p.refunded ? (
                  <Pill tone="red">Qaytarilgan{p.refundedAt ? ` · ${fmtDate(p.refundedAt)}` : ""}</Pill>
                ) : (
                  <Pill tone="green">Qabul qilingan</Pill>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CenterDetail({ centerId, from, to }: { centerId: string; from: string; to: string }) {
  const toast = useStableToast();
  const [data, setData] = useState<{ payments: OnlinePayment[]; payouts: Payout[] } | null>(null);
  useEffect(() => {
    api<{ payments: OnlinePayment[]; payouts: Payout[] }>(`/api/v1/creator/settlements/${centerId}?${new URLSearchParams({ from, to })}`)
      .then(setData)
      .catch((e) => toast.error(errText(e)));
  }, [centerId, from, to, toast]);
  if (!data) return <Loader2 className="w-5 h-5 animate-spin" />;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      <div className="xl:col-span-2">
        <h4 className="text-sm font-semibold mb-2">Davrdagi onlayn to‘lovlar</h4>
        <OnlinePaymentsTable payments={data.payments} />
      </div>
      <div>
        <h4 className="text-sm font-semibold mb-2">O‘tkazmalar tarixi</h4>
        <PayoutList payouts={data.payouts} />
      </div>
    </div>
  );
}

export function PayoutList({ payouts, showCenter }: { payouts: Payout[]; showCenter?: boolean }) {
  if (!payouts.length) return <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali o‘tkazma yo‘q</p>;
  return (
    <ul className="divide-y divide-[hsl(var(--border))]">
      {payouts.map((p) => (
        <li key={p.id} className="py-2 flex items-start justify-between gap-3 text-sm">
          <div className="min-w-0">
            <div className="font-medium">{showCenter ? p.centerName : fmtDate(p.paidAt)}</div>
            <div className="text-xs text-[hsl(var(--muted-foreground))] truncate">
              {showCenter ? `${fmtDate(p.paidAt)}${p.note ? ` · ${p.note}` : ""}` : p.note}
            </div>
          </div>
          <span className="font-semibold whitespace-nowrap">{som(p.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Creator: markazlar bilan onlayn to‘lovlar hisob-kitobi — komissiya, o‘tkazmalar va qoldiq. */
export function Settlements() {
  const toast = useStableToast();
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [payForm, setPayForm] = useState<{ centerId: string; amount: string; paidAt: string; note: string } | null>(null);
  const [rateEdit, setRateEdit] = useState<{ centerId: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<Data>(`/api/v1/creator/settlements?${new URLSearchParams({ from, to })}`));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [from, to, toast]);
  useEffect(() => {
    load();
  }, [load]);

  const submit = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      setPayForm(null);
      setRateEdit(null);
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const t = data?.totals;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Markazlar bilan hisob-kitob</h2>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Click/Payme orqali tushgan pul, platforma komissiyasi ({data?.globalCommissionPercent ?? 0}% umumiy) va markazga
            o‘tkazilgan summalar
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PeriodPicker
            from={from}
            to={to}
            onChange={(f, t2) => {
              setFrom(f);
              setTo(t2);
            }}
          />
          <a className={btnGhost} href={`/api/v1/creator/settlements/export?${new URLSearchParams({ from, to })}`}>
            <ArrowDownToLine className="w-4 h-4" /> Excel
          </a>
        </div>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard title="Sof tushum (davr)" value={t ? som(t.net) : "—"} icon={Wallet} />
        <StatCard title="Komissiya (davr)" value={t ? som(t.commission) : "—"} icon={Percent} iconColor="text-violet-600" iconBg="bg-violet-100 dark:bg-violet-950/40" />
        <StatCard title="O‘tkazilgan (davr)" value={t ? som(t.paidOut) : "—"} icon={Send} iconColor="text-emerald-600" iconBg="bg-emerald-100 dark:bg-emerald-950/40" />
        <StatCard title="Markazlarga qarz (jami)" value={t ? som(t.balance) : "—"} icon={Scale} iconColor="text-amber-600" iconBg="bg-amber-100 dark:bg-amber-950/40" />
      </div>

      <Panel title="Markazlar" icon={<HandCoins className="w-4 h-4" />}>
        {!data ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[hsl(var(--muted-foreground))]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Markaz</th>
                  <th className="py-2 pr-3 font-medium text-right">Tushum</th>
                  <th className="py-2 pr-3 font-medium text-right">Qaytarilgan</th>
                  <th className="py-2 pr-3 font-medium text-right">Komissiya</th>
                  <th className="py-2 pr-3 font-medium text-right">Markazga</th>
                  <th className="py-2 pr-3 font-medium text-right">O‘tkazilgan</th>
                  <th className="py-2 pr-3 font-medium text-right">Qoldiq (jami)</th>
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <Fragment key={r.centerId}>
                    <tr className="border-t border-[hsl(var(--border))] align-top">
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          className="flex items-center gap-1 font-medium cursor-pointer text-left"
                          onClick={() => setOpen(open === r.centerId ? null : r.centerId)}
                        >
                          {open === r.centerId ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                          {r.centerName}
                        </button>
                        <div className="pl-5 text-xs text-[hsl(var(--muted-foreground))]">
                          {r.centerCode} · {r.payments} ta to‘lov
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{som(r.collected)}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{r.refunds ? `−${som(r.refunds)}` : "—"}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">
                        {som(r.commission)}
                        <div>
                          {rateEdit?.centerId === r.centerId ? (
                            <span className="inline-flex items-center gap-1 mt-1">
                              <input
                                className={cn(inputCls, "h-8 w-20")}
                                value={rateEdit.value}
                                placeholder="umumiy"
                                onChange={(e) => setRateEdit({ centerId: r.centerId, value: e.target.value })}
                              />
                              <button
                                type="button"
                                className={btnGhost}
                                disabled={busy}
                                onClick={() =>
                                  submit(
                                    () =>
                                      api("/api/v1/creator/settlements/commission", {
                                        method: "PUT",
                                        json: { centerId: r.centerId, percent: rateEdit.value.trim() || null },
                                      }),
                                    "Komissiya saqlandi"
                                  )
                                }
                              >
                                OK
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="text-xs underline cursor-pointer text-[hsl(var(--muted-foreground))]"
                              onClick={() =>
                                setRateEdit({ centerId: r.centerId, value: r.customCommission ? String(r.commissionPercent) : "" })
                              }
                            >
                              {r.commissionPercent}%{r.customCommission ? " (alohida)" : ""}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap font-medium">{som(r.owed)}</td>
                      <td className="py-2 pr-3 text-right whitespace-nowrap">{som(r.paidOut)}</td>
                      <td className={cn("py-2 pr-3 text-right whitespace-nowrap font-semibold", r.balance > 0 && "text-amber-600")}>
                        {som(r.balance)}
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          className={btnGhost}
                          onClick={() =>
                            setPayForm({ centerId: r.centerId, amount: String(Math.max(r.balance, 0)), paidAt: today(), note: "" })
                          }
                        >
                          <Send className="w-4 h-4" /> O‘tkazildi
                        </button>
                      </td>
                    </tr>
                    {payForm?.centerId === r.centerId && (
                      <tr>
                        <td colSpan={8} className="pb-3">
                          <form
                            className="flex flex-wrap items-end gap-2 rounded-xl bg-[hsl(var(--muted))] p-3"
                            onSubmit={(e) => {
                              e.preventDefault();
                              submit(
                                () => api("/api/v1/creator/settlements/payouts", { method: "POST", json: payForm }),
                                "O‘tkazma qayd etildi"
                              );
                            }}
                          >
                            <label className="space-y-1 text-xs">
                              Summa (so‘m)
                              <input
                                className={cn(inputCls, "w-40")}
                                inputMode="numeric"
                                value={payForm.amount}
                                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value.replace(/\D/g, "") })}
                              />
                            </label>
                            <label className="space-y-1 text-xs">
                              Sana
                              <input
                                type="date"
                                className={cn(inputCls, "w-40")}
                                value={payForm.paidAt}
                                max={today()}
                                onChange={(e) => setPayForm({ ...payForm, paidAt: e.target.value })}
                              />
                            </label>
                            <label className="space-y-1 text-xs flex-1 min-w-48">
                              Izoh
                              <input
                                className={inputCls}
                                value={payForm.note}
                                placeholder="Masalan: bank o‘tkazmasi №123"
                                onChange={(e) => setPayForm({ ...payForm, note: e.target.value })}
                              />
                            </label>
                            <button type="submit" className={btnPrimary} disabled={busy || !Number(payForm.amount)}>
                              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Saqlash
                            </button>
                            <button type="button" className={btnGhost} onClick={() => setPayForm(null)}>
                              Bekor
                            </button>
                          </form>
                        </td>
                      </tr>
                    )}
                    {open === r.centerId && (
                      <tr>
                        <td colSpan={8} className="pb-4">
                          <CenterDetail centerId={r.centerId} from={from} to={to} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="So‘nggi o‘tkazmalar" icon={<Send className="w-4 h-4" />}>
        {data ? <PayoutList payouts={data.payouts} showCenter /> : <Loader2 className="w-6 h-6 animate-spin" />}
      </Panel>
    </div>
  );
}
