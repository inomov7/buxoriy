"use client";

import { useState, useEffect } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import { 
  PhoneForwarded, 
  Search, 
  Clock, 
  CheckCircle2, 
  PhoneCall, 
  Calendar, 
  AlertCircle, 
  Plus,
  Loader2
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { usePulse } from "@/components/realtime/realtime-pulse";

interface CallbackItem {
  id: string;
  leadName: string;
  phone: string;
  course: string;
  scheduledTime: string;
  priority: "HIGH" | "MEDIUM" | "LOW";
  notes: string;
  status: "PENDING" | "COMPLETED";
}

export default function CallbacksPage() {
  const [callbacks, setCallbacks] = useState<CallbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("cc-callbacks:searchQuery", "");

  const fetchCallbacks = (isInitial = false) => {
    if (isInitial) setLoading(true);
    fetch("/api/v1/call-center/callbacks")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setCallbacks(data);
        }
      })
      .catch((err) => console.error("Fetch callbacks error:", err))
      .finally(() => {
        if (isInitial) setLoading(false);
      });
  };

  useEffect(() => {
    fetchCallbacks(true);
  }, []);
  usePulse((d) => {
    if (d.callbacksChanged || d.leadsChanged) fetchCallbacks(false);
  });

  const filteredCallbacks = callbacks.filter(
    (c) =>
      c.leadName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone.includes(searchQuery) ||
      c.course.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleMarkComplete = async (id: string) => {
    try {
      await fetch("/api/v1/call-center/callbacks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isCompleted: true }),
      });
      fetchCallbacks();
    } catch (err) {
      console.error(err);
    }
  };

  const pendingCount = callbacks.filter((c) => c.status === "PENDING").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          Qayta Qo&apos;ng&apos;iroqlar (Callbacks)
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Belgilangan vaqtda mijozlar bilan qayta aloqaga chiqish eslatmalari
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <StatCard
          title="Kutilayotgan qo'ng'iroqlar"
          value={pendingCount.toString()}
          icon={PhoneForwarded}
          iconColor="text-amber-500"
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
        <StatCard
          title="Yuqori muhimlikda"
          value={callbacks.filter((c) => c.priority === "HIGH" && c.status === "PENDING").length.toString()}
          icon={AlertCircle}
          iconColor="text-red-500"
          iconBg="bg-red-50 dark:bg-red-950/40"
        />
        <StatCard
          title="Bajarilgan bugun"
          value={callbacks.filter((c) => c.status === "COMPLETED").length.toString()}
          icon={CheckCircle2}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
      </div>

      {/* Search */}
      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="Mijoz ismi yoki telefon raqami bo'yicha qidiruv..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>
      </div>

      {/* List */}
      <div className="space-y-3">
        {filteredCallbacks.map((item) => (
          <div
            key={item.id}
            className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              item.status === "COMPLETED"
                ? "bg-[hsl(var(--muted))]/30 border-[hsl(var(--border))] opacity-70"
                : "bg-[hsl(var(--card))] border-[hsl(var(--border))] shadow-sm hover:shadow-md"
            }`}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-3">
                <h3 className="font-bold text-base text-[hsl(var(--foreground))]">
                  {item.leadName}
                </h3>
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold uppercase ${
                    item.priority === "HIGH"
                      ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400"
                      : item.priority === "MEDIUM"
                      ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
                      : "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400"
                  }`}
                >
                  {item.priority}
                </span>

                {item.status === "COMPLETED" && (
                  <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Bajarildi
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[hsl(var(--muted-foreground))]">
                <a
                  href={`tel:${item.phone}`}
                  className="font-mono text-sm font-semibold text-[hsl(var(--primary))] flex items-center gap-1 hover:underline"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  {item.phone}
                </a>
                <span>• Kurs: <b className="text-[hsl(var(--foreground))]">{item.course}</b></span>
                <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {item.scheduledTime}
                </span>
              </div>

              <p className="text-xs text-[hsl(var(--foreground))] bg-[hsl(var(--muted))]/60 p-2 rounded-xl">
                {item.notes}
              </p>
            </div>

            {item.status === "PENDING" && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => handleMarkComplete(item.id)}
                  className="px-3.5 py-2 rounded-xl border border-emerald-500 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold transition-colors cursor-pointer"
                >
                  ✓ Bajarildi
                </button>

                <a
                  href={`tel:${item.phone}`}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl gradient-primary text-white text-xs font-semibold hover:opacity-90 shadow-sm active:scale-95 transition-all cursor-pointer"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  Qo&apos;ng&apos;iroq qilish
                </a>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
