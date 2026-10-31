"use client";

import { useEffect, useState } from "react";
import { Percent, Loader2 } from "lucide-react";

const inputCls =
  "h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]";

/** O‘quvchi kartochkasida: shaxsiy chegirma (to‘lov qabul qilinganda avtomatik qo‘llanadi). Ruxsat bo‘lmasa ko‘rinmaydi. */
export function StudentDiscount({ studentId }: { studentId: string }) {
  const [loaded, setLoaded] = useState<{ percent: number; note: string | null } | null>(null);
  const [hidden, setHidden] = useState(false);
  const [percent, setPercent] = useState("0");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch(`/api/v1/owner/discounts/${studentId}`)
      .then(async (r) => {
        if (r.status === 403) return setHidden(true);
        if (!r.ok) return;
        const d = await r.json();
        setLoaded(d);
        setPercent(String(d.percent));
        setNote(d.note ?? "");
      })
      .catch(() => undefined);
  }, [studentId]);

  if (hidden) return null;

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await fetch(`/api/v1/owner/discounts/${studentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ percent: Number(percent) || 0, note }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Saqlab bo‘lmadi");
      setLoaded(d);
      setMessage({ ok: true, text: d.percent ? `Chegirma ${d.percent}% — keyingi to‘lovlarda qo‘llanadi` : "Chegirma olib tashlandi" });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Xatolik" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[hsl(var(--border))] p-4 space-y-3">
      <p className="font-semibold text-sm flex items-center gap-2">
        <Percent className="w-4 h-4 text-amber-500" /> Shaxsiy chegirma
        {loaded && loaded.percent > 0 && <span className="text-xs font-normal text-amber-600">hozir {loaded.percent}%</span>}
      </p>
      <div className="flex gap-2">
        <input value={percent} onChange={(e) => setPercent(e.target.value.replace(/\D/g, "").slice(0, 2))} className={`${inputCls} w-20`} aria-label="Foiz" />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Sabab (masalan, a'lochi, ijtimoiy)" className={`${inputCls} flex-1`} />
        <button
          onClick={save}
          disabled={busy}
          className="h-10 px-4 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-sm font-medium inline-flex items-center gap-2"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
        </button>
      </div>
      {message && <p className={`text-xs ${message.ok ? "text-emerald-600" : "text-rose-600"}`}>{message.text}</p>}
    </div>
  );
}
