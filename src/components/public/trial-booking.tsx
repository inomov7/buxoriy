"use client";

import { useMemo, useState } from "react";
import { Loader2, CheckCircle2, CalendarDays } from "lucide-react";

const inputCls =
  "w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]";

export interface PublicSlot {
  groupId: string;
  group: string;
  course: string;
  at: string;
  free: number;
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("uz-UZ", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" });

/** Bepul sinov darsiga yozilish: bo‘sh joyi bor guruhning aniq dars vaqtini tanlash. */
export function TrialBooking({ code, slots }: { code: string; slots: PublicSlot[] }) {
  const courses = useMemo(() => [...new Set(slots.map((s) => s.course))], [slots]);
  const [course, setCourse] = useState(courses[0] ?? "");
  const [pick, setPick] = useState<PublicSlot | null>(null);
  const [form, setForm] = useState({ name: "", phone: "" });
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const list = slots.filter((s) => s.course === course).slice(0, 12);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pick) return setError("Dars vaqtini tanlang");
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/v1/public/trial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, center_code: code, groupId: pick.groupId, at: pick.at }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Yuborib bo‘lmadi");
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xatolik");
      setState("idle");
    }
  };

  if (state === "done" && pick) {
    return (
      <div className="rounded-2xl bg-emerald-500/10 p-6 text-center">
        <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
        <p className="font-semibold mt-3">Sinov darsiga yozildingiz!</p>
        <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
          {pick.course} · {fmt(pick.at)}. Administrator tasdiqlash uchun qo‘ng‘iroq qiladi.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {courses.length > 1 && (
        <select value={course} onChange={(e) => (setCourse(e.target.value), setPick(null))} className={inputCls}>
          {courses.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      )}
      <div className="grid grid-cols-2 gap-2">
        {list.map((s) => {
          const active = pick?.groupId === s.groupId && pick.at === s.at;
          return (
            <button
              type="button"
              key={`${s.groupId}-${s.at}`}
              onClick={() => setPick(s)}
              className={`rounded-xl border px-3 py-2 text-left text-sm ${active ? "border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/10" : "border-[hsl(var(--border))]"}`}
            >
              <span className="flex items-center gap-1.5 font-medium">
                <CalendarDays className="w-3.5 h-3.5" /> {fmt(s.at)}
              </span>
              <span className="text-xs text-[hsl(var(--muted-foreground))]">
                {s.group} · {s.free} joy
              </span>
            </button>
          );
        })}
      </div>
      <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ism va familiya" className={inputCls} />
      <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Telefon: 90 123 45 67" inputMode="tel" className={inputCls} />
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button
        disabled={state === "busy"}
        className="w-full h-12 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
      >
        {state === "busy" && <Loader2 className="w-4 h-4 animate-spin" />} Sinov darsiga yozilish
      </button>
    </form>
  );
}
