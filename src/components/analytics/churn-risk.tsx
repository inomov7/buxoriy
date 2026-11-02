"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, ShieldAlert, Phone, Check } from "lucide-react";
import { api, errText, ago, Panel, Pill, btnGhost, btnPrimary, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface Risk {
  studentId: string;
  name: string;
  phone: string;
  parentPhone: string | null;
  group: string;
  score: number;
  reasons: string[];
  followUp: { id: string; status: "OPEN" | "DONE"; note: string | null; createdAt: string } | null;
}

/** Ketish xavfi: qoldirishlar, baho tushishi, to‘lov kechikishi va faolsizlik — operator qo‘ng‘iroq qilib natijani yozadi. */
export function ChurnRisk() {
  const toast = useStableToast();
  const [min, setMin] = useState(40);
  const [risks, setRisks] = useState<Risk[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRisks((await api<{ risks: Risk[] }>(`/api/v1/owner/churn?min=${min}`)).risks);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [min, toast]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (key: string, body: Record<string, unknown>, ok: string) => {
    setBusy(key);
    try {
      await api("/api/v1/owner/churn", { method: "POST", json: body });
      toast.success(ok);
      setNotes((n) => ({ ...n, [key]: "" }));
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Ketish xavfi" description="Darsni qoldirayotgan, bahosi tushgan, to‘lovi kechikkan o‘quvchilar — vaqtida qo‘ng‘iroq qiling">
        <select value={min} onChange={(e) => setMin(Number(e.target.value))} className={inputCls}>
          <option value={60}>Faqat yuqori xavf (60+)</option>
          <option value={40}>O‘rta va yuqori (40+)</option>
          <option value={20}>Hammasi (20+)</option>
        </select>
      </PageHeader>
      <Panel icon={<ShieldAlert className="w-4 h-4" />} title={risks ? `${risks.length} ta o‘quvchi` : "O‘quvchilar"}>
        {!risks ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : risks.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Xavf ostidagi o‘quvchi yo‘q.</p>
        ) : (
          <div className="divide-y divide-[hsl(var(--border))]">
            {risks.map((r) => {
              const open = r.followUp?.status === "OPEN";
              return (
                <div key={r.studentId} className="py-3 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Pill tone={r.score >= 60 ? "red" : "amber"}>{r.score}</Pill>
                      <span className="font-semibold">{r.name}</span>
                      <span className="text-xs text-[hsl(var(--muted-foreground))]">{r.group}</span>
                    </div>
                    <p className="text-sm mt-1">{r.reasons.join(" · ")}</p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1 flex gap-3 flex-wrap">
                      <a href={`tel:${r.phone}`} className="inline-flex items-center gap-1 hover:underline">
                        <Phone className="w-3 h-3" /> {r.phone}
                      </a>
                      {r.parentPhone && (
                        <a href={`tel:${r.parentPhone}`} className="hover:underline">
                          Ota-ona: {r.parentPhone}
                        </a>
                      )}
                    </p>
                    {r.followUp?.status === "DONE" && (
                      <p className="text-xs mt-1 text-emerald-700 dark:text-emerald-400">
                        Gaplashilgan ({ago(r.followUp.createdAt)}): {r.followUp.note}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2 items-start">
                    {open ? (
                      <>
                        <input
                          value={notes[r.followUp!.id] ?? ""}
                          onChange={(e) => setNotes({ ...notes, [r.followUp!.id]: e.target.value })}
                          placeholder="Suhbat natijasi"
                          className={inputCls}
                        />
                        <button
                          disabled={busy === r.followUp!.id}
                          onClick={() => act(r.followUp!.id, { action: "done", id: r.followUp!.id, note: notes[r.followUp!.id] ?? "" }, "Natija saqlandi")}
                          className={btnPrimary}
                        >
                          <Check className="w-4 h-4" /> Yopish
                        </button>
                      </>
                    ) : (
                      <button disabled={busy === r.studentId} onClick={() => act(r.studentId, { action: "take", studentId: r.studentId }, "Vazifa ochildi")} className={btnGhost}>
                        {busy === r.studentId ? <Loader2 className="w-4 h-4 animate-spin" /> : <Phone className="w-4 h-4" />} Qo‘ng‘iroq qilaman
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
