"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { api, btnPrimary, errText, inputCls, useStableToast } from "@/components/growth/common";
import { cn } from "@/lib/utils";

interface Criterion {
  key: string;
  label: string;
  weight: number;
}

const LEVELS = [
  [0, "Yo‘q"],
  [1, "Qisman"],
  [2, "Ha"],
] as const;

/** Qo‘ng‘iroqni mezonlar bo‘yicha baholash (super admin). Ball operator KPI’siga tushadi. */
export function CallReviewPanel({ callId, onSaved }: { callId: string; onSaved: () => void }) {
  const toast = useStableToast();
  const [criteria, setCriteria] = useState<Criterion[] | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api<{ criteria: Criterion[]; review: { scores: Record<string, number>; comment: string | null } | null }>(`/api/v1/owner/call-reviews?callId=${encodeURIComponent(callId)}`)
      .then((d) => {
        if (!alive) return;
        setCriteria(d.criteria);
        setScores(d.review?.scores ?? {});
        setComment(d.review?.comment ?? "");
      })
      .catch((e) => toast.error(errText(e)));
    return () => {
      alive = false;
    };
  }, [callId, toast]);

  if (!criteria) {
    return (
      <div className="mt-2 p-3 flex justify-center">
        <Loader2 className="w-4 h-4 animate-spin" />
      </div>
    );
  }
  const max = criteria.reduce((a, c) => a + c.weight * 2, 0);
  const got = criteria.reduce((a, c) => a + c.weight * (scores[c.key] ?? 0), 0);
  const score = max ? Math.round((got / max) * 100) : 0;

  const save = async () => {
    setBusy(true);
    try {
      await api("/api/v1/owner/call-reviews", { method: "POST", json: { callId, scores, comment } });
      toast.success(`Baholandi: ${score} ball`);
      onSaved();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/30 space-y-2">
      {criteria.map((c) => (
        <div key={c.key} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {c.label}
            {c.weight > 1 && <span className="text-[11px] text-[hsl(var(--muted-foreground))]"> ×{c.weight}</span>}
          </span>
          <div className="flex gap-1">
            {LEVELS.map(([v, label]) => (
              <button
                key={v}
                type="button"
                onClick={() => setScores({ ...scores, [c.key]: v })}
                className={cn(
                  "px-2.5 py-1 rounded-lg border text-xs cursor-pointer",
                  (scores[c.key] ?? 0) === v
                    ? v === 2
                      ? "bg-emerald-600 border-emerald-600 text-white"
                      : v === 1
                        ? "bg-amber-500 border-amber-500 text-white"
                        : "bg-rose-600 border-rose-600 text-white"
                    : "border-[hsl(var(--border))]"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} maxLength={1000} placeholder="Izoh operatorga (nima yaxshi, nimani o‘zgartirish kerak)" className={`${inputCls} h-auto py-2`} />
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold">{score} / 100 ball</span>
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => void save()}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
        </button>
      </div>
    </div>
  );
}
