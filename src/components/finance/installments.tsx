"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import { CalendarClock, CheckCircle2, Loader2, Plus, X } from "lucide-react";
import { api, btnGhost, btnPrimary, errText, fmtDate, inputCls, Panel, Pill, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface Item {
  id: string;
  seq: number;
  dueDate: string;
  amount: number;
  paidAmount: number;
  state: "PAID" | "PARTIAL" | "OVERDUE" | "UPCOMING";
}
interface Plan {
  id: string;
  status: "ACTIVE" | "COMPLETED" | "CANCELLED";
  student: { id: string; name: string; phone: string; parentPhone: string | null };
  course: string;
  total: number;
  months: number;
  paid: number;
  left: number;
  overdue: number;
  next: Item | null;
  items: Item[];
  note: string | null;
}
interface Options {
  courses: { id: string; name: string; price: number; groups?: { id: string; name: string; teacher: string }[] }[];
  students: { id: string; name: string; phone: string; courseIds: string[]; groupOptions?: { id: string; courseId: string }[] }[];
}
const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;
const STATE: Record<Item["state"], [string, "green" | "amber" | "red" | "muted"]> = {
  PAID: ["To‘langan", "green"],
  PARTIAL: ["Qisman", "amber"],
  OVERDUE: ["Muddati o‘tgan", "red"],
  UPCOMING: ["Kutilmoqda", "muted"],
};
const METHODS = [
  ["CASH", "Naqd"],
  ["BANK_CARD", "Karta"],
  ["CLICK", "Click"],
  ["PAYME", "Payme"],
  ["OTHER", "Boshqa"],
];

export function Installments() {
  const toast = useStableToast();
  const [status, setStatus] = usePersistentState("installments:status", "ACTIVE");
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<Plan | null>(null);

  const load = useCallback(async () => {
    try {
      setPlans(await api<Plan[]>(`/api/v1/owner/installments?status=${status}`));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [status, toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const cancel = async (p: Plan) => {
    if (!confirm(`${p.student.name} — rejani bekor qilasizmi? Eslatmalar to‘xtaydi, qilingan to‘lovlar saqlanadi.`)) return;
    try {
      await api(`/api/v1/owner/installments/${p.id}`, { method: "DELETE" });
      toast.success("Reja bekor qilindi");
      await load();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const overdueTotal = (plans ?? []).reduce((a, p) => a + p.overdue, 0);
  return (
    <div className="space-y-6">
      <PageHeader title="Bo‘lib to‘lash" description="Kurs pulini qismlarga bo‘lish — har qism to‘langanda abonement mutanosib uzayadi, muddatida avtomatik eslatma">
        <button className={btnPrimary} onClick={() => setCreating(true)}>
          <Plus className="w-4 h-4" /> Yangi reja
        </button>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2">
        {[
          ["ACTIVE", "Faol"],
          ["COMPLETED", "Tugagan"],
          ["CANCELLED", "Bekor qilingan"],
        ].map(([v, l]) => (
          <button key={v} onClick={() => setStatus(v)} className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${status === v ? "bg-[hsl(var(--primary))] text-white" : "bg-[hsl(var(--muted))]"}`}>
            {l}
          </button>
        ))}
        {status === "ACTIVE" && overdueTotal > 0 && <Pill tone="red">Muddati o‘tgan qarz: {som(overdueTotal)}</Pill>}
      </div>
      {!plans ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : plans.length === 0 ? (
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Reja yo‘q.</p>
      ) : (
        <div className="grid lg:grid-cols-2 gap-4">
          {plans.map((p) => (
            <Panel key={p.id}>
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{p.student.name}</p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      {p.course} · {p.months} oy · {p.student.phone}
                    </p>
                  </div>
                  {p.overdue > 0 ? <Pill tone="red">{som(p.overdue)} kechikkan</Pill> : p.status === "COMPLETED" ? <Pill tone="green">To‘liq to‘landi</Pill> : null}
                </div>
                <div>
                  <div className="h-2 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${Math.round((p.paid / p.total) * 100)}%` }} />
                  </div>
                  <p className="text-xs mt-1 text-[hsl(var(--muted-foreground))]">
                    {som(p.paid)} / {som(p.total)} · qoldi <b className="text-[hsl(var(--foreground))]">{som(p.left)}</b>
                  </p>
                </div>
                <div className="space-y-1">
                  {p.items.map((x) => (
                    <div key={x.id} className="flex items-center justify-between text-xs">
                      <span>
                        {x.seq}-qism · {fmtDate(x.dueDate)} · {som(x.amount)}
                        {x.paidAmount > 0 && x.paidAmount < x.amount ? ` (to‘landi ${som(x.paidAmount)})` : ""}
                      </span>
                      <Pill tone={STATE[x.state][1]}>{STATE[x.state][0]}</Pill>
                    </div>
                  ))}
                </div>
                {p.note && <p className="text-xs text-[hsl(var(--muted-foreground))]">{p.note}</p>}
                {p.status === "ACTIVE" && (
                  <div className="flex gap-2">
                    <button className={btnPrimary} onClick={() => setPaying(p)}>
                      <CheckCircle2 className="w-4 h-4" /> To‘lov qabul qilish
                    </button>
                    <button className={btnGhost} onClick={() => cancel(p)}>
                      Bekor qilish
                    </button>
                  </div>
                )}
              </div>
            </Panel>
          ))}
        </div>
      )}
      {creating && <CreatePlan onClose={() => setCreating(false)} onDone={() => { setCreating(false); void load(); }} />}
      {paying && <PayPlan plan={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); void load(); }} />}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold flex items-center gap-2">
            <CalendarClock className="w-4 h-4" /> {title}
          </h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[hsl(var(--muted))] cursor-pointer" aria-label="Yopish">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function PayPlan({ plan, onClose, onDone }: { plan: Plan; onClose: () => void; onDone: () => void }) {
  const toast = useStableToast();
  const suggested = plan.next ? plan.next.amount - plan.next.paidAmount : plan.left;
  const [amount, setAmount] = useState(String(suggested));
  const [method, setMethod] = useState("CASH");
  const [busy, setBusy] = useState(false);
  const pay = async () => {
    setBusy(true);
    try {
      const r = await api<{ receiptNumber: string; subscriptionUntil: string; completed: boolean }>(`/api/v1/owner/installments/${plan.id}`, { method: "POST", json: { amount: Number(amount), method } });
      toast.success(`To‘lov saqlandi (${r.receiptNumber}). Abonement ${fmtDate(r.subscriptionUntil)} gacha${r.completed ? " · reja to‘liq yopildi" : ""}`);
      onDone();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`${plan.student.name} — to‘lov`} onClose={onClose}>
      <p className="text-sm text-[hsl(var(--muted-foreground))]">
        Qolgan qarz: <b>{som(plan.left)}</b>. Summa navbatdagi qismlarga taqsimlanadi.
      </p>
      <label className="block space-y-1">
        <span className="text-xs font-semibold">Summa</span>
        <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className={inputCls} />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-semibold">Usul</span>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls}>
          {METHODS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <button className={btnPrimary} disabled={busy || !Number(amount)} onClick={pay}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Qabul qilish
      </button>
    </Modal>
  );
}

function CreatePlan({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useStableToast();
  const [opts, setOpts] = useState<Options | null>(null);
  const [q, setQ] = useState("");
  const [f, setF] = useState({ studentId: "", courseId: "", groupId: "", months: "3", parts: "3", total: "", firstDate: new Date().toLocaleDateString("en-CA"), intervalDays: "30", note: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Options>("/api/v1/owner/payments/options").then(setOpts).catch((e) => toast.error(errText(e)));
  }, [toast]);
  const matches = useMemo(() => (opts?.students ?? []).filter((s) => q.length >= 2 && (s.name.toLowerCase().includes(q.toLowerCase()) || s.phone.includes(q))).slice(0, 8), [opts, q]);
  const student = opts?.students.find((s) => s.id === f.studentId);
  const course = opts?.courses.find((c) => c.id === f.courseId);
  const pickCourse = (id: string, months = f.months) => {
    const c = opts?.courses.find((x) => x.id === id);
    setF((p) => ({ ...p, courseId: id, total: c ? String(c.price * Number(months || 1)) : p.total, groupId: student?.groupOptions?.find((g) => g.courseId === id)?.id ?? "" }));
  };
  const create = async () => {
    setBusy(true);
    try {
      await api("/api/v1/owner/installments", {
        method: "POST",
        json: { ...f, total: Number(f.total), parts: Number(f.parts), months: Number(f.months), intervalDays: Number(f.intervalDays), groupId: f.groupId || undefined },
      });
      toast.success("Reja yaratildi");
      onDone();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const part = Number(f.total) && Number(f.parts) ? Math.floor(Number(f.total) / Number(f.parts)) : 0;
  return (
    <Modal title="Yangi bo‘lib to‘lash rejasi" onClose={onClose}>
      {!opts ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <div className="space-y-3 text-sm">
          {student ? (
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[hsl(var(--muted))]">
              <span>
                <b>{student.name}</b> · {student.phone}
              </span>
              <button className="text-xs text-[hsl(var(--primary))] cursor-pointer" onClick={() => setF({ ...f, studentId: "", courseId: "" })}>
                O‘zgartirish
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="O‘quvchi ismi yoki telefoni" className={inputCls} />
              {matches.map((s) => (
                <button
                  key={s.id}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-[hsl(var(--muted))] text-xs cursor-pointer"
                  onClick={() => {
                    setF({ ...f, studentId: s.id });
                    const c = opts.courses.find((x) => !s.courseIds.length || s.courseIds.includes(x.id));
                    if (c) setTimeout(() => pickCourse(c.id), 0);
                  }}
                >
                  {s.name} · {s.phone}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold">Kurs</span>
              <select value={f.courseId} onChange={(e) => pickCourse(e.target.value)} className={inputCls} disabled={!student}>
                <option value="">Tanlang</option>
                {opts.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {som(c.price)}/oy
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Guruh / ustoz</span>
              <select value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })} className={inputCls} disabled={!course}>
                <option value="">Guruhsiz</option>
                {(course?.groups ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} — {g.teacher}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Necha oylik kurs</span>
              <input value={f.months} onChange={(e) => { const m = e.target.value.replace(/\D/g, ""); setF({ ...f, months: m, total: course ? String(course.price * Number(m || 1)) : f.total }); }} className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Umumiy summa</span>
              <input value={f.total} onChange={(e) => setF({ ...f, total: e.target.value.replace(/\D/g, "") })} className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Qismlar soni (2–12)</span>
              <input value={f.parts} onChange={(e) => setF({ ...f, parts: e.target.value.replace(/\D/g, "") })} className={inputCls} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold">Oraliq (kun)</span>
              <input value={f.intervalDays} onChange={(e) => setF({ ...f, intervalDays: e.target.value.replace(/\D/g, "") })} className={inputCls} />
            </label>
            <label className="space-y-1 col-span-2">
              <span className="text-xs font-semibold">Birinchi to‘lov sanasi</span>
              <input type="date" value={f.firstDate} onChange={(e) => setF({ ...f, firstDate: e.target.value })} className={inputCls} />
            </label>
          </div>
          <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={300} placeholder="Izoh (ixtiyoriy)" className={inputCls} />
          {part > 0 && <p className="text-xs text-[hsl(var(--muted-foreground))]">Har qism ≈ {som(part)}; har to‘lovda abonement to‘langan ulushga mutanosib uzayadi.</p>}
          <button className={btnPrimary} disabled={busy || !f.studentId || !f.courseId || !Number(f.total)} onClick={create}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Yaratish
          </button>
        </div>
      )}
    </Modal>
  );
}
