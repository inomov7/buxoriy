"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, CheckCircle2, Building2 } from "lucide-react";

const inputCls =
  "w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]";

/** O‘quv markazi o‘zi ro‘yxatdan o‘tadi: 14 kunlik bepul sinov, keyin oylik ijara. */
export default function SignupPage() {
  const [form, setForm] = useState({ centerName: "", code: "", city: "", firstName: "", lastName: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ code: string; trialUntil: string } | null>(null);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/public/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Ro‘yxatdan o‘tib bo‘lmadi");
      setDone(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xatolik");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[hsl(var(--background))] flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-xl">
        {done ? (
          <div className="text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h1 className="text-xl font-bold">Markazingiz tayyor!</h1>
            <p className="text-sm text-[hsl(var(--muted-foreground))]">
              {new Date(done.trialUntil).toLocaleDateString("ru-RU")} gacha bepul foydalaning. O‘quvchilar ilovada markazingizni <b>{done.code}</b> kodi bilan topadi.
            </p>
            <Link href="/login" className="inline-flex h-11 px-6 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold items-center">
              Kirish
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-11 h-11 rounded-2xl bg-[hsl(var(--primary))]/10 flex items-center justify-center">
                <Building2 className="w-5 h-5 text-[hsl(var(--primary))]" />
              </div>
              <div>
                <h1 className="text-xl font-bold">O‘quv markazingizni ulang</h1>
                <p className="text-sm text-[hsl(var(--muted-foreground))]">14 kun bepul · CRM va o‘quvchilar ilovasi</p>
              </div>
            </div>
            <input required value={form.centerName} onChange={(e) => set("centerName", e.target.value)} placeholder="Markaz nomi" className={inputCls} />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={form.code}
                onChange={(e) => set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12))}
                placeholder="Qisqa kod (masalan, SMART)"
                className={inputCls}
              />
              <input value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Shahar" className={inputCls} />
            </div>
            <p className="text-xs font-semibold pt-2">Super admin (siz)</p>
            <div className="grid grid-cols-2 gap-2">
              <input required value={form.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="Ism" className={inputCls} />
              <input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} placeholder="Familiya" className={inputCls} />
            </div>
            <input required value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="Telefon (login): 90 123 45 67" inputMode="tel" className={inputCls} />
            <input required type="password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="Parol (kamida 8 belgi)" autoComplete="new-password" className={inputCls} />
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <button disabled={busy} className="w-full h-12 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Bepul boshlash
            </button>
            <p className="text-xs text-center text-[hsl(var(--muted-foreground))]">
              Hisobingiz bormi?{" "}
              <Link href="/login" className="text-[hsl(var(--primary))] hover:underline">
                Kirish
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
