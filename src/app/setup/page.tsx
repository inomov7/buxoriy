"use client";

import { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";

const inputCls =
  "w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]";

/** Birinchi ishga tushirish: bazada foydalanuvchi yo‘q — super admin (siz) shu yerda yaratiladi va darhol kiradi. */
export default function SetupPage() {
  const [state, setState] = useState<"loading" | "open" | "closed">("loading");
  const [form, setForm] = useState({ centerName: "", firstName: "", lastName: "", phone: "", password: "", password2: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    fetch("/api/v1/setup", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => (d.needed ? setState("open") : window.location.replace("/login")))
      .catch(() => setState("closed"));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.password2) return setError("Parollar bir xil emas");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Sozlab bo‘lmadi");
      // Darhol kirish
      const login = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: data.phone, password: form.password }),
      }).then((r) => r.json());
      window.location.assign(login?.data?.redirectTo || "/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xatolik");
      setBusy(false);
    }
  };

  if (state !== "open") {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[hsl(var(--muted-foreground))]">
        {state === "loading" ? <Loader2 className="w-5 h-5 animate-spin" /> : "Server bilan bog‘lanib bo‘lmadi — sahifani yangilang"}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[hsl(var(--background))] flex items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-6 shadow-xl space-y-3">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold">CRM’ni ishga tushirish</h1>
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Super admin hisobingizni yarating (bir marta)</p>
          </div>
        </div>
        <input required value={form.centerName} onChange={(e) => set("centerName", e.target.value)} placeholder="O‘quv markazi nomi" className={inputCls} />
        <div className="grid grid-cols-2 gap-2">
          <input required value={form.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="Ism" className={inputCls} />
          <input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} placeholder="Familiya" className={inputCls} />
        </div>
        <input required value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="Telefon (login): 90 123 45 67" inputMode="tel" className={inputCls} />
        <input required type="password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="Parol (kamida 8 belgi)" autoComplete="new-password" className={inputCls} />
        <input required type="password" value={form.password2} onChange={(e) => set("password2", e.target.value)} placeholder="Parolni takrorlang" autoComplete="new-password" className={inputCls} />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <button disabled={busy} className="w-full h-12 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Yaratish va kirish
        </button>
      </form>
    </div>
  );
}
