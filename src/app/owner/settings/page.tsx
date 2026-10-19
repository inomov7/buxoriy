"use client";

import { useState, useEffect } from "react";
import { 
  Settings, 
  Building, 
  DoorOpen, 
  ShieldCheck, 
  Bell, 
  Save, 
  CheckCircle2 
} from "lucide-react";

export default function SettingsPage() {
  const [centerName, setCenterName] = useState("Ta'lim Markazi ERP");
  const [phone, setPhone] = useState("+998 71 200 00 00");
  const [address, setAddress] = useState("Toshkent shahri");
  const [subscriptionDays, setSubscriptionDays] = useState("30");
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("crm_center_settings");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.centerName) setCenterName(parsed.centerName);
        if (parsed.phone) setPhone(parsed.phone);
        if (parsed.address) setAddress(parsed.address);
        if (parsed.subscriptionDays) setSubscriptionDays(parsed.subscriptionDays);
      } catch (_) {}
    }
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem(
      "crm_center_settings",
      JSON.stringify({ centerName, phone, address, subscriptionDays })
    );
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          Tizim Sozlamalari
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Markaz ma&apos;lumotlari, xonalar, filiallar va qabul qoidalari
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6 max-w-2xl">
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4">
          <h3 className="font-bold text-base text-[hsl(var(--foreground))] flex items-center gap-2">
            <Building className="w-4 h-4 text-[hsl(var(--primary))]" />
            Markaz Umumiy Ma&apos;lumotlari
          </h3>

          <div className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                Markaz nomi
              </label>
              <input
                type="text"
                value={centerName}
                onChange={(e) => setCenterName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                Aloqa telefoni
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                Manzil
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
              />
            </div>
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4">
          <h3 className="font-bold text-base text-[hsl(var(--foreground))] flex items-center gap-2">
            <DoorOpen className="w-4 h-4 text-[hsl(var(--primary))]" />
            Abonement & To&apos;lov Qoidalari
          </h3>

          <div>
            <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
              Standart abonement davri (kun)
            </label>
            <input
              type="number"
              value={subscriptionDays}
              onChange={(e) => setSubscriptionDays(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-mono text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          className="flex items-center gap-2 px-6 py-3 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer"
        >
          {isSaved ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              Sozlamalar saqlandi!
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              Sozlamalarni saqlash
            </>
          )}
        </button>
      </form>
    </div>
  );
}
