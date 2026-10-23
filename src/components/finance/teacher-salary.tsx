"use client";

import { useEffect, useState } from "react";
import { Loader2, Wallet } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { useStableToast, api, errText, fmtDate, Panel, Pill } from "@/components/growth/common";
import { som } from "./finance-dashboard";
import { SALARY_TYPES } from "./salaries-manager";

interface Data {
  current: {
    rule: { type: keyof typeof SALARY_TYPES; amount: number } | null;
    lessons: number;
    students: number;
    revenue: number;
    amount: number;
    paid: { amount: number; paidAt: string } | null;
  } | null;
  payouts: { month: string; amount: number; paidAt: string }[];
}

/** Ustoz: joriy oy oyligi hisobi va to‘lovlar tarixi. */
export function TeacherSalary() {
  const toast = useStableToast();
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    api<Data>("/api/v1/teacher/salary").then(setData).catch((e) => toast.error(errText(e)));
  }, [toast]);
  const c = data?.current;
  return (
    <div className="space-y-6">
      <PageHeader title="Oyligim" description="Joriy oy bo‘yicha hisob markaz qoidasiga ko‘ra avtomatik yuritiladi" />
      {!data ? (
        <Loader2 className="w-6 h-6 animate-spin" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Panel title="Shu oy" icon={<Wallet className="w-4 h-4 text-violet-500" />} className="lg:col-span-2">
            {!c ? (
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Ma’lumot yo‘q</p>
            ) : (
              <>
                <p className="text-4xl font-bold">{som(c.paid?.amount ?? c.amount)}</p>
                <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
                  {c.rule
                    ? `${SALARY_TYPES[c.rule.type]}: ${c.rule.type === "PERCENT" ? `${c.rule.amount}%` : som(c.rule.amount)}`
                    : "Qoida hali belgilanmagan — markaz rahbariga murojaat qiling"}
                </p>
                <div className="grid grid-cols-3 gap-3 mt-5">
                  {[
                    ["Darslar", c.lessons],
                    ["O‘quvchilar", c.students],
                    ["Guruhlar tushumi", som(c.revenue)],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl bg-[hsl(var(--muted))]/50 p-3">
                      <div className="text-xs text-[hsl(var(--muted-foreground))]">{label}</div>
                      <div className="text-lg font-bold mt-0.5">{value}</div>
                    </div>
                  ))}
                </div>
                {c.paid && <Pill tone="green">To‘langan {fmtDate(c.paid.paidAt)}</Pill>}
              </>
            )}
          </Panel>
          <Panel title="To‘lovlar tarixi">
            {data.payouts.length === 0 ? (
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali to‘lov yo‘q</p>
            ) : (
              <ul className="divide-y divide-[hsl(var(--border))]">
                {data.payouts.map((p) => (
                  <li key={p.month} className="flex justify-between py-2.5 text-sm">
                    <span>{p.month}</span>
                    <span className="font-semibold">{som(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
