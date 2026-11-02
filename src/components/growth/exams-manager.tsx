"use client";

import { useCallback, useEffect, useState } from "react";
import { GraduationCap, Loader2, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, fmtDate, Panel, Pill, btnPrimary, btnGhost, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface ExamRow {
  id: string;
  title: string;
  date: string;
  group: string;
  maxScore: number;
  passScore: number;
  results: number;
  average: number | null;
  passed: number;
}

/** Imtihonlar: yaratish, natija kiritish (o‘quvchi va ota-onaga xabar boradi), o‘rtacha ball va o‘tganlar. */
export function ExamsManager() {
  const toast = useStableToast();
  const [data, setData] = useState<{ groups: { id: string; name: string }[]; exams: ExamRow[] } | null>(null);
  const [form, setForm] = useState({ groupId: "", title: "", date: new Date().toISOString().slice(0, 10), maxScore: "100", passScore: "60" });
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/v1/teacher/exams"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api<{ id: string }>("/api/v1/teacher/exams", {
        method: "POST",
        json: { ...form, maxScore: Number(form.maxScore), passScore: Number(form.passScore) },
      });
      toast.success("Imtihon yaratildi — natijalarni kiriting");
      setForm((f) => ({ ...f, title: "" }));
      await load();
      setOpen(r.id);
    } catch (err) {
      toast.error(errText(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Imtihonlar" description="Oylik va modul imtihonlari: natijalar o‘quvchi ilovasida va ota-onaga bildirishnoma sifatida boradi" />
      <Panel title="Yangi imtihon" icon={<Plus className="w-4 h-4 text-[hsl(var(--primary))]" />}>
        <form onSubmit={create} className="grid grid-cols-1 md:grid-cols-6 gap-2">
          <select required value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} className={inputCls}>
            <option value="">Guruh</option>
            {data?.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Nomi (masalan, Oktabr imtihoni)" className={cn(inputCls, "md:col-span-2")} />
          <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
          <div className="flex gap-1">
            <input value={form.maxScore} onChange={(e) => setForm({ ...form, maxScore: e.target.value.replace(/\D/g, "") })} title="Maksimal ball" className={inputCls} />
            <input value={form.passScore} onChange={(e) => setForm({ ...form, passScore: e.target.value.replace(/\D/g, "") })} title="O‘tish bali" className={inputCls} />
          </div>
          <button className={btnPrimary}>Yaratish</button>
        </form>
        <p className="text-xs text-[hsl(var(--muted-foreground))] mt-2">Ikki son: maksimal ball va o‘tish bali.</p>
      </Panel>

      <Panel title="Imtihonlar" icon={<GraduationCap className="w-4 h-4 text-violet-500" />}>
        {!data ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : data.exams.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali imtihon yo‘q</p>
        ) : (
          <div className="divide-y divide-[hsl(var(--border))]">
            {data.exams.map((e) => (
              <div key={e.id} className="py-3 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-[200px]">
                  <p className="font-medium">{e.title}</p>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {e.group} · {fmtDate(e.date)} · {e.maxScore} ball (o‘tish {e.passScore})
                  </p>
                </div>
                <Pill>{e.results} natija</Pill>
                {e.average !== null && <Pill tone="violet">o‘rtacha {e.average}</Pill>}
                {e.results > 0 && <Pill tone="green">o‘tdi {e.passed}</Pill>}
                <button onClick={() => setOpen(e.id)} className={cn(btnGhost, "h-8")}>
                  Natijalar
                </button>
              </div>
            ))}
          </div>
        )}
      </Panel>
      {open && <ResultsModal id={open} onClose={() => setOpen(null)} onSaved={load} />}
    </div>
  );
}

function ResultsModal({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const toast = useStableToast();
  const [data, setData] = useState<{ exam: { title: string; maxScore: number; passScore: number }; students: { id: string; name: string; score: number | null; comment: string | null }[] } | null>(null);
  const [scores, setScores] = useState<Record<string, { score: string; comment: string }>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<NonNullable<typeof data>>(`/api/v1/teacher/exams/${id}`)
      .then((d) => {
        setData(d);
        setScores(Object.fromEntries(d.students.map((s) => [s.id, { score: s.score?.toString() ?? "", comment: s.comment ?? "" }])));
      })
      .catch((e) => toast.error(errText(e)));
  }, [id, toast]);

  const save = async () => {
    setBusy(true);
    try {
      const r = await api<{ saved: number }>(`/api/v1/teacher/exams/${id}`, {
        method: "PUT",
        json: { results: Object.entries(scores).map(([studentId, v]) => ({ studentId, score: v.score, comment: v.comment })) },
      });
      toast.success(`${r.saved} ta natija saqlandi`);
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirm("Imtihon va uning natijalari o‘chirilsinmi?")) return;
    try {
      await api(`/api/v1/teacher/exams/${id}`, { method: "DELETE" });
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-lg">{data?.exam.title ?? "Natijalar"}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]" aria-label="Yopish">
            <X className="w-4 h-4" />
          </button>
        </div>
        {!data ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <>
            <p className="text-xs text-[hsl(var(--muted-foreground))] mb-3">
              Maksimal {data.exam.maxScore} · o‘tish {data.exam.passScore}. Bo‘sh qoldirilgan — kiritilmaydi.
            </p>
            <div className="space-y-2">
              {data.students.map((s) => {
                const v = scores[s.id] ?? { score: "", comment: "" };
                const n = v.score === "" ? null : Number(v.score);
                return (
                  <div key={s.id} className="grid grid-cols-[1fr_80px_1fr] gap-2 items-center">
                    <span className="text-sm truncate">{s.name}</span>
                    <input
                      value={v.score}
                      onChange={(e) => setScores({ ...scores, [s.id]: { ...v, score: e.target.value.replace(/\D/g, "") } })}
                      className={cn(inputCls, n === null ? "" : n >= data.exam.passScore ? "border-emerald-500" : "border-rose-500")}
                      placeholder="—"
                    />
                    <input value={v.comment} onChange={(e) => setScores({ ...scores, [s.id]: { ...v, comment: e.target.value } })} placeholder="Izoh" className={inputCls} />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between mt-5">
              <button onClick={remove} className={cn(btnGhost, "text-rose-600")}>
                <Trash2 className="w-4 h-4" /> O‘chirish
              </button>
              <button onClick={save} disabled={busy} className={btnPrimary}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash va xabar berish
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
