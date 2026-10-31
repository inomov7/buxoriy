"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRightLeft, Check, X, Loader2 } from "lucide-react";
import { api, errText, fmtDate, Panel, Pill, btnPrimary, btnGhost, useStableToast } from "@/components/growth/common";

interface PlanRequest {
  id: string;
  center: { id: string; name: string; code: string; monthlyPrice: number };
  fromLabel: string;
  toLabel: string;
  toPrice: number | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  note: string | null;
  answer: string | null;
  createdAt: string;
}

const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;

/** Creator: markazlarning tarif o‘zgartirish so‘rovlari — tasdiqlash yoki rad etish. */
export function PlanRequests() {
  const toast = useStableToast();
  const [data, setData] = useState<{ pending: number; requests: PlanRequest[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/v1/creator/plan-requests"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const decide = async (r: PlanRequest, approve: boolean) => {
    const answer = approve ? "" : prompt("Rad etish sababi (markazga ko‘rinadi):") ?? null;
    if (answer === null) return;
    setBusy(r.id);
    try {
      await api(`/api/v1/creator/plan-requests/${r.id}`, { method: "PATCH", json: { approve, answer } });
      toast.success(approve ? `${r.center.name}: «${r.toLabel}» tarifi yoqildi` : "So‘rov rad etildi");
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  if (!data || data.requests.length === 0) return null;
  const shown = data.requests.filter((r) => r.status === "PENDING").concat(data.requests.filter((r) => r.status !== "PENDING").slice(0, 3));

  return (
    <Panel
      title="Tarif o‘zgartirish so‘rovlari"
      icon={<ArrowRightLeft className="w-4 h-4 text-violet-500" />}
      action={data.pending > 0 ? <Pill tone="amber">{data.pending} ta kutilmoqda</Pill> : null}
      className="mb-6"
    >
      <div className="divide-y divide-[hsl(var(--border))]">
        {shown.map((r) => (
          <div key={r.id} className="py-3 flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[220px]">
              <p className="text-sm font-medium">
                {r.center.name} <span className="text-[hsl(var(--muted-foreground))]">({r.center.code})</span>
              </p>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                {r.fromLabel} → <b className="text-[hsl(var(--foreground))]">{r.toLabel}</b>
                {r.toPrice ? ` · ${som(r.center.monthlyPrice)} → ${som(r.toPrice)}/oy` : ""} · {fmtDate(r.createdAt, true)}
              </p>
              {r.note && <p className="text-xs mt-0.5">«{r.note}»</p>}
            </div>
            {r.status === "PENDING" ? (
              <div className="flex gap-2">
                {busy === r.id && <Loader2 className="w-4 h-4 animate-spin self-center" />}
                <button onClick={() => decide(r, true)} disabled={!!busy} className={btnPrimary}>
                  <Check className="w-4 h-4" /> Tasdiqlash
                </button>
                <button onClick={() => decide(r, false)} disabled={!!busy} className={btnGhost}>
                  <X className="w-4 h-4" /> Rad etish
                </button>
              </div>
            ) : (
              <Pill tone={r.status === "APPROVED" ? "green" : r.status === "REJECTED" ? "red" : "muted"}>
                {r.status === "APPROVED" ? "Tasdiqlangan" : r.status === "REJECTED" ? "Rad etilgan" : "Bekor qilingan"}
              </Pill>
            )}
          </div>
        ))}
      </div>
    </Panel>
  );
}
