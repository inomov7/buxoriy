"use client";

import { useEffect, useState } from "react";
import { Building, CheckCircle2, DoorOpen, ExternalLink, Loader2, Save, ShieldCheck } from "lucide-react";
import { OwnerExtraSettings } from "@/components/settings/owner-extra-settings";

interface CenterSettings {
  centerName: string;
  phone: string;
  email: string;
  address: string;
  telegram: string;
  workingHours: string;
  defaultSubscriptionDays: number;
}

const EMPTY: CenterSettings = {
  centerName: "",
  phone: "",
  email: "",
  address: "",
  telegram: "",
  workingHours: "",
  defaultSubscriptionDays: 30,
};

const inputClass =
  "w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none";

export default function SettingsPage() {
  const [form, setForm] = useState<CenterSettings>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/v1/owner/settings")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setForm({ ...EMPTY, ...d }))
      .catch(() => setStatus({ ok: false, text: "Sozlamalarni yuklab bo'lmadi" }))
      .finally(() => setLoading(false));
  }, []);

  const set = <K extends keyof CenterSettings>(key: K, value: CenterSettings[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/v1/owner/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      setStatus(res.ok ? { ok: true, text: "Sozlamalar saqlandi" } : { ok: false, text: data.error || "Saqlashda xatolik" });
    } catch {
      setStatus({ ok: false, text: "Server bilan bog'lanib bo'lmadi" });
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof CenterSettings, label: string, placeholder = "", type = "text") => (
    <div>
      <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">{label}</label>
      <input
        type={type}
        value={form[key]}
        placeholder={placeholder}
        onChange={(e) =>
          set(key, (type === "number" ? Number(e.target.value) : e.target.value) as CenterSettings[typeof key])
        }
        className={inputClass}
      />
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">Tizim sozlamalari</h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Markaz ma&apos;lumotlari mobil ilovada va maxfiylik siyosatida ko&apos;rsatiladi
        </p>
      </div>

      {loading ? (
        <div className="flex p-10">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6 max-w-2xl">
          <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4">
            <h3 className="font-bold text-base text-[hsl(var(--foreground))] flex items-center gap-2">
              <Building className="w-4 h-4 text-[hsl(var(--primary))]" />
              Markaz ma&apos;lumotlari
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              {field("centerName", "Markaz nomi", "Alif Academy")}
              {field("phone", "Aloqa telefoni", "+998 71 200 00 00")}
              {field("email", "Email (maxfiylik so'rovlari uchun)", "info@markaz.uz", "email")}
              {field("telegram", "Telegram", "@alif_academy")}
              {field("workingHours", "Ish vaqti", "Du–Sh, 9:00–20:00")}
              {field("address", "Manzil", "Toshkent sh., ...")}
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4">
            <h3 className="font-bold text-base text-[hsl(var(--foreground))] flex items-center gap-2">
              <DoorOpen className="w-4 h-4 text-[hsl(var(--primary))]" />
              Abonement qoidalari
            </h3>
            {field("defaultSubscriptionDays", "Yangi kurslar uchun standart abonement davri (kun)", "30", "number")}
          </div>

          <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-3">
            <h3 className="font-bold text-base text-[hsl(var(--foreground))] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[hsl(var(--primary))]" />
              Do&apos;konlar uchun ommaviy sahifalar
            </h3>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              App Store va Google Play bu havolalarni talab qiladi. Domen ulanganidan keyin to&apos;liq manzilni kiriting.
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                ["/privacy", "Maxfiylik siyosati"],
                ["/delete-account", "Hisobni o'chirish"],
              ].map(([href, label]) => (
                <a
                  key={href}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--primary))] flex items-center gap-1.5"
                >
                  {label} <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          </div>

          {status && (
            <div
              className={`text-sm p-3 rounded-xl border ${
                status.ok
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/10 border-red-500/30 text-red-600"
              }`}
            >
              {status.text}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-6 py-3 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : status?.ok ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            Sozlamalarni saqlash
          </button>
        </form>
      )}

      <OwnerExtraSettings />
    </div>
  );
}
