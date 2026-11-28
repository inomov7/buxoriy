"use client";

import { useState } from "react";
import { Loader2, CheckCircle2 } from "lucide-react";

const inputCls =
  "w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]";

/** Markaz sahifasidagi "Kursga yozilish" formasi — lead sifatida CRM'ga tushadi. */
export function ApplyForm({ code, courses }: { code: string; courses: string[] }) {
  const [form, setForm] = useState({ name: "", phone: "", course: courses[0] ?? "" });
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("busy");
    setError(null);
    try {
      const res = await fetch("/api/v1/public/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Reklama/landing UTM belgilari sahifa manzilidan (masalan ?utm_source=instagram&utm_campaign=kuz)
        body: JSON.stringify({
          ...form,
          center_code: code,
          ...Object.fromEntries(
            [...new URLSearchParams(window.location.search)].filter(([k]) => /^utm_(source|medium|campaign|content|term)$/.test(k))
          ),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Yuborib bo‘lmadi");
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xatolik");
      setState("idle");
    }
  };

  if (state === "done") {
    return (
      <div className="rounded-2xl bg-emerald-500/10 p-6 text-center">
        <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
        <p className="font-semibold mt-3">Ariza qabul qilindi!</p>
        <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">Administrator tez orada siz bilan bog‘lanadi.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ism va familiya" className={inputCls} />
      <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Telefon: 90 123 45 67" inputMode="tel" className={inputCls} />
      {courses.length > 0 && (
        <select value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} className={inputCls}>
          {courses.map((c) => (
            <option key={c}>{c}</option>
          ))}
          <option value="">Hali bilmayman — maslahat kerak</option>
        </select>
      )}
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button
        disabled={state === "busy"}
        className="w-full h-12 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
      >
        {state === "busy" && <Loader2 className="w-4 h-4 animate-spin" />} Kursga yozilish
      </button>
      <p className="text-[11px] text-center text-[hsl(var(--muted-foreground))]">Telefon raqamingiz faqat siz bilan bog‘lanish uchun ishlatiladi.</p>
    </form>
  );
}
