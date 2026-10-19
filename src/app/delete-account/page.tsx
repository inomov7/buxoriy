"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";

export default function DeleteAccountPage() {
  const [phone, setPhone] = useState("+998 ");
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/public/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setDone(true);
      else setError(data.error || "Xatolik yuz berdi");
    } catch {
      setError("Server bilan bog'lanib bo'lmadi");
    } finally {
      setLoading(false);
    }
  };

  const input =
    "w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]";

  return (
    <main className="min-h-screen bg-[hsl(var(--background))] text-[hsl(var(--foreground))] flex items-center justify-center p-5">
      <div className="w-full max-w-md p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-5">
        <div className="space-y-1">
          <h1 className="text-xl font-bold">Hisobni o&apos;chirish</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Alif Academy ilovasidagi o&apos;quvchi hisobingizni butunlay o&apos;chirish
          </p>
        </div>

        {done ? (
          <div className="flex gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-sm">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            Hisobingiz o&apos;chirildi. Shaxsiy ma&apos;lumotlaringiz tizimdan olib tashlandi.
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="flex gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Ism, telefon raqam, chat rasmi, bildirishnomalar va qurilmalar o&apos;chiriladi. To&apos;lov va davomat
                yozuvlari markaz hisobi uchun anonim holda qoladi. Bu amalni qaytarib bo&apos;lmaydi.
              </span>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Telefon raqam (login)</span>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" required className={input} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold">Parol</span>
              <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" required className={input} />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
              Hisobim o&apos;chirilishini tasdiqlayman
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              type="submit"
              disabled={!confirmed || loading}
              className="w-full h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              Hisobni o&apos;chirish
            </button>
            <p className="text-xs text-center text-[hsl(var(--muted-foreground))]">
              Parolni unutgan bo&apos;lsangiz, ilovada &laquo;Parolni unutdingizmi?&raquo; orqali tiklang yoki markazga murojaat qiling.
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
