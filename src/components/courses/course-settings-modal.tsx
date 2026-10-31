"use client";

import { useState } from "react";
import { X, Plus, Trash2, Loader2, Wand2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, btnPrimary, btnGhost, inputCls, useStableToast } from "@/components/growth/common";

export interface TariffRow {
  id?: string;
  name: string;
  months: number;
  price: number;
  isActive: boolean;
}

export interface CourseForSettings {
  id: string;
  name: string;
  description: string;
  price: number;
  subscriptionDays: number;
  isActive: boolean;
  tariffs: TariffRow[];
}

const som = (n: number) => `${Math.round(n).toLocaleString("ru-RU")} so‘m`;

/** Kurs sozlamalari: nom, narx, abonement kunlari, faol/arxiv va tariflar (oylik, 3 oylik, 6 oylik...). */
export function CourseSettingsModal({ course, onClose, onSaved }: { course: CourseForSettings; onClose: () => void; onSaved: () => void }) {
  const toast = useStableToast();
  const [form, setForm] = useState({
    name: course.name,
    description: course.description,
    price: String(course.price),
    subscriptionDays: String(course.subscriptionDays),
    isActive: course.isActive,
  });
  const [tariffs, setTariffs] = useState<TariffRow[]>(course.tariffs);
  const [busy, setBusy] = useState(false);
  const monthly = Number(form.price) || 0;

  const update = (i: number, patch: Partial<TariffRow>) => setTariffs((t) => t.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  // Tez boshlash: oylik, 3 oy (−5%), 6 oy (−10%), 12 oy (−15%)
  const generate = () =>
    setTariffs(
      [
        [1, 0, "Oylik"],
        [3, 5, "3 oylik"],
        [6, 10, "6 oylik"],
        [12, 15, "Yillik"],
      ].map(([m, off, name]) => ({
        name: `${name}${off ? ` (−${off}%)` : ""}`,
        months: m as number,
        price: Math.round((monthly * (m as number) * (100 - (off as number))) / 100 / 1000) * 1000,
        isActive: true,
      }))
    );

  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/v1/owner/courses/${course.id}`, {
        method: "PATCH",
        json: { ...form, price: Number(form.price), subscriptionDays: Number(form.subscriptionDays) },
      });
      await api(`/api/v1/owner/courses/${course.id}/tariffs`, { method: "PUT", json: { tariffs } });
      toast.success("Kurs saqlandi");
      onSaved();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-lg">Kurs sozlamalari</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]" aria-label="Yopish">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs font-medium sm:col-span-2">
            Nomi
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </label>
          <label className="text-xs font-medium">
            Oylik narx (so‘m)
            <input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/\D/g, "") })} className={inputCls} />
          </label>
          <label className="text-xs font-medium">
            Bir oy necha kun
            <input value={form.subscriptionDays} onChange={(e) => setForm({ ...form, subscriptionDays: e.target.value.replace(/\D/g, "") })} className={inputCls} />
          </label>
          <label className="text-xs font-medium sm:col-span-2">
            Tavsif
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className={cn(inputCls, "h-auto py-2")} />
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Faol (o‘chirilsa — yangi to‘lov va guruhlarda tanlanmaydi, eski ma’lumotlar saqlanadi)
          </label>
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between mb-2">
            <div>
              <p className="font-semibold">Tariflar</p>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">Narx — butun muddat uchun. To‘lovda tanlanadi, chegirmalar avtomatik qo‘shiladi.</p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={generate} disabled={!monthly} className={btnGhost} title="1, 3, 6, 12 oylik tariflarni yaratish">
                <Wand2 className="w-4 h-4" /> Avtomatik
              </button>
              <button
                type="button"
                onClick={() => setTariffs((t) => [...t, { name: "", months: 1, price: monthly, isActive: true }])}
                className={btnGhost}
              >
                <Plus className="w-4 h-4" /> Qo‘shish
              </button>
            </div>
          </div>
          {tariffs.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))] py-3">Tarif yo‘q — to‘lovda oylik narx × oylar hisoblanadi.</p>
          ) : (
            <div className="space-y-2">
              {tariffs.map((t, i) => {
                const perMonth = t.months ? t.price / t.months : 0;
                const saving = monthly && t.months ? Math.round((1 - perMonth / monthly) * 100) : 0;
                return (
                  <div key={t.id ?? `new-${i}`} className="grid grid-cols-[1fr_80px_140px_auto] gap-2 items-center">
                    <input value={t.name} onChange={(e) => update(i, { name: e.target.value })} placeholder="Nomi" className={inputCls} />
                    <select value={t.months} onChange={(e) => update(i, { months: Number(e.target.value) })} className={inputCls}>
                      {Array.from({ length: 12 }, (_, k) => k + 1).map((m) => (
                        <option key={m} value={m}>
                          {m} oy
                        </option>
                      ))}
                    </select>
                    <div>
                      <input value={String(t.price)} onChange={(e) => update(i, { price: Number(e.target.value.replace(/\D/g, "")) || 0 })} className={inputCls} />
                      <p className="text-[10px] text-[hsl(var(--muted-foreground))] mt-0.5">
                        {som(perMonth)}/oy{saving > 0 ? ` · −${saving}%` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <input type="checkbox" title="Faol" checked={t.isActive} onChange={(e) => update(i, { isActive: e.target.checked })} />
                      <button type="button" onClick={() => setTariffs((rows) => rows.filter((_, j) => j !== i))} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10" aria-label="O‘chirish">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 mt-6">
          <button onClick={onClose} className={btnGhost}>
            Bekor qilish
          </button>
          <button onClick={save} disabled={busy} className={btnPrimary}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
          </button>
        </div>
      </div>
    </div>
  );
}
