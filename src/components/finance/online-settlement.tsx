"use client";

import { useCallback, useEffect, useState } from "react";
import { CreditCard, Loader2, Percent, Scale, Send, Wallet } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { useStableToast, api, errText, Panel } from "@/components/growth/common";
import {
  OnlinePaymentsTable,
  PayoutList,
  PeriodPicker,
  monthStart,
  som,
  today,
  type OnlinePayment,
} from "@/components/creator/settlements";

interface Data {
  summary: {
    centerName: string;
    commissionPercent: number;
    collected: number;
    refunds: number;
    net: number;
    commission: number;
    owed: number;
    paidOut: number;
    payments: number;
    balance: number;
  };
  payments: OnlinePayment[];
  payouts: { id: string; amount: number; paidAt: string; note: string | null }[];
}

/**
 * Markaz egasi (faqat o‘qish): o‘quvchilar ilovada Click/Payme orqali platformaga to‘lagan pul,
 * ushlab qolingan komissiya, markazga o‘tkazilgan summalar va qoldiq.
 */
export function OnlineSettlement() {
  const toast = useStableToast();
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<Data | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Data>(`/api/v1/owner/online-settlement?${new URLSearchParams({ from, to })}`));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [from, to, toast]);
  useEffect(() => {
    load();
  }, [load]);

  const s = data?.summary;
  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <CreditCard className="w-5 h-5" /> Onlayn to‘lovlar (Click / Payme)
          </h2>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            O‘quvchilar ilovada platforma orqali to‘laydi; platforma {s ? `${s.commissionPercent}%` : ""} komissiyani ushlab
            qolib, qolganini markazga o‘tkazadi.
          </p>
        </div>
        <PeriodPicker
          from={from}
          to={to}
          onChange={(f, t) => {
            setFrom(f);
            setTo(t);
          }}
        />
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard title="Tushgan (qaytarishlarsiz)" value={s ? som(s.net) : "—"} icon={Wallet} />
        <StatCard title="Platforma komissiyasi" value={s ? som(s.commission) : "—"} icon={Percent} iconColor="text-violet-600" iconBg="bg-violet-100 dark:bg-violet-950/40" />
        <StatCard title="Markazga o‘tkazilgan" value={s ? som(s.paidOut) : "—"} icon={Send} iconColor="text-emerald-600" iconBg="bg-emerald-100 dark:bg-emerald-950/40" />
        <StatCard title="Olinishi kerak (jami)" value={s ? som(s.balance) : "—"} icon={Scale} iconColor="text-amber-600" iconBg="bg-amber-100 dark:bg-amber-950/40" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel title="Onlayn to‘lovlar" className="xl:col-span-2">
          {data ? <OnlinePaymentsTable payments={data.payments} /> : <Loader2 className="w-6 h-6 animate-spin" />}
        </Panel>
        <Panel title="Platformadan o‘tkazmalar">
          {data ? <PayoutList payouts={data.payouts} /> : <Loader2 className="w-6 h-6 animate-spin" />}
        </Panel>
      </div>
    </section>
  );
}
