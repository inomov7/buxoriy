"use client";

import { useState, useEffect } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import { 
  CalendarClock, 
  Search, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  User, 
  Send,
  RefreshCw
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { useToast } from "@/components/shared/toast";

interface SubscriptionItem {
  id: string;
  studentName: string;
  studentPhone: string;
  groupName: string;
  courseName: string;
  startDate: string;
  endDate: string;
  daysRemaining: number;
  status: "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "FROZEN";
  frozenUntil: string | null;
  freezeReason: string | null;
}

export default function SubscriptionsPage() {
  const toast = useToast();
  const [subscriptions, setSubscriptions] = useState<SubscriptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("owner-subs:searchQuery", "");
  const [statusFilter, setStatusFilter] = usePersistentState("owner-subs:statusFilter", "ALL");

  const [reloadKey, setReloadKey] = useState(0);
  const reload = () => setReloadKey((k) => k + 1);

  const freeze = async (s: SubscriptionItem) => {
    const reason = prompt(`${s.studentName} abonementi muzlatilsinmi? Sababini yozing (masalan, kasallik):`);
    if (!reason) return;
    const days = prompt("Necha kunga? (bo'sh qoldirsangiz — qo'lda ochilguncha)", "14");
    const res = await fetch(`/api/v1/owner/subscriptions/${s.id}/freeze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, days: days?.trim() ? Number(days) : undefined }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success("Abonement muzlatildi — kunlar sanalmaydi");
      reload();
    } else toast.error(data.error || "Muzlatib bo'lmadi");
  };

  const unfreeze = async (s: SubscriptionItem) => {
    const res = await fetch(`/api/v1/owner/subscriptions/${s.id}/freeze`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(`Abonement ochildi, ${data.frozenDays} kun qo'shildi`);
      reload();
    } else toast.error(data.error || "Ochib bo'lmadi");
  };

  const remind = async (s: SubscriptionItem) => {
    const sms = confirm("SMS ham yuborilsinmi? (Bekor — faqat ilova va Telegram)");
    const res = await fetch(`/api/v1/owner/subscriptions/${s.id}/remind`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sms }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(
        sms && data.sms !== "SENT"
          ? "Ilova/Telegram orqali yuborildi; SMS yuborilmadi (provayder sozlanmagan yoki xato)"
          : "Eslatma yuborildi"
      );
    } else toast.error(data.error || "Yuborib bo'lmadi");
  };

  useEffect(() => {
    fetch("/api/v1/owner/subscriptions")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setSubscriptions(
            data.map((s: any) => ({
              id: s.id,
              studentName: s.studentName,
              studentPhone: s.phone,
              groupName: s.groupName,
              courseName: s.courseName,
              startDate: s.startDate,
              endDate: s.endDate,
              daysRemaining: s.daysLeft ?? 0,
              frozenUntil: s.frozenUntil ?? null,
              freezeReason: s.freezeReason ?? null,
              status:
                s.status === "FROZEN"
                  ? "FROZEN"
                  : typeof s.daysLeft === "number" && s.daysLeft <= 0
                    ? "EXPIRED"
                    : typeof s.daysLeft === "number" && s.daysLeft < 5
                      ? "EXPIRING_SOON"
                      : "ACTIVE",
            }))
          );
        }
      })
      .catch((err) => console.error("Fetch subscriptions error:", err))
      .finally(() => setLoading(false));
  }, [reloadKey]);

  const filtered = subscriptions.filter((s) => {
    const matches =
      s.studentName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.studentPhone.includes(searchQuery) ||
      s.groupName.toLowerCase().includes(searchQuery.toLowerCase());

    if (statusFilter === "ALL") return matches;
    return matches && s.status === statusFilter;
  });

  const expiringSoonCount = subscriptions.filter((s) => s.status === "EXPIRING_SOON").length;
  const expiredCount = subscriptions.filter((s) => s.status === "EXPIRED").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          Abonementlar Nazorati
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          O&apos;quvchilarning 30 kunlik abonement muddati, tugash arafasidagi to&apos;lov eslatmalari
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="Tugash arafasida (3 kun ichida)"
          value={expiringSoonCount.toString()}
          icon={Clock}
          iconColor="text-amber-500"
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
        <StatCard
          title="Muddati o'tgan (Qarzdor)"
          value={expiredCount.toString()}
          icon={AlertTriangle}
          iconColor="text-red-500"
          iconBg="bg-red-50 dark:bg-red-950/40"
        />
        <StatCard
          title="Faol abonementlar"
          value={subscriptions.filter((s) => s.status === "ACTIVE").length.toString()}
          icon={CheckCircle2}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="O'quvchi ismi yoki telefon raqami bo'yicha qidirish..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: "ALL", label: "Barchasi" },
            { id: "EXPIRING_SOON", label: "Tugash arafasida" },
            { id: "EXPIRED", label: "Tugagan" },
            { id: "ACTIVE", label: "Faol" },
            { id: "FROZEN", label: "Muzlatilgan" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all ${
                statusFilter === tab.id
                  ? "bg-[hsl(var(--primary))] text-white shadow-sm"
                  : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[hsl(var(--muted))]/60 text-xs uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
              <tr>
                <th className="px-6 py-4 font-semibold">O&apos;quvchi</th>
                <th className="px-6 py-4 font-semibold">Guruh & Kurs</th>
                <th className="px-6 py-4 font-semibold">Boshlanish</th>
                <th className="px-6 py-4 font-semibold">Tugash sanasi</th>
                <th className="px-6 py-4 font-semibold">Qolgan muddat</th>
                <th className="px-6 py-4 font-semibold">Holat</th>
                <th className="px-6 py-4 font-semibold text-right">Harakat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-[hsl(var(--muted))]/30 transition-colors">
                  <td className="px-6 py-4 font-medium text-[hsl(var(--foreground))]">
                    <div>{s.studentName}</div>
                    <div className="text-xs font-mono text-[hsl(var(--muted-foreground))]">{s.studentPhone}</div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-[hsl(var(--muted))] font-semibold text-[hsl(var(--foreground))]">
                      {s.groupName}
                    </span>
                    <div className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">{s.courseName}</div>
                  </td>
                  <td className="px-6 py-4 text-xs text-[hsl(var(--muted-foreground))]">{s.startDate}</td>
                  <td className="px-6 py-4 text-xs font-semibold text-[hsl(var(--foreground))]">{s.endDate}</td>
                  <td className="px-6 py-4 font-bold text-xs">
                    {s.daysRemaining < 0 ? (
                      <span className="text-red-600 dark:text-red-400">
                        {Math.abs(s.daysRemaining)} kun o&apos;tib ketdi
                      </span>
                    ) : s.daysRemaining <= 3 ? (
                      <span className="text-amber-600 dark:text-amber-400">
                        {s.daysRemaining} kun qoldi
                      </span>
                    ) : (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {s.daysRemaining} kun qoldi
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    {s.status === "EXPIRED" && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400">
                        Tugagan
                      </span>
                    )}
                    {s.status === "EXPIRING_SOON" && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                        Ogohlantirish
                      </span>
                    )}
                    {s.status === "ACTIVE" && (
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                        Faol
                      </span>
                    )}
                    {s.status === "FROZEN" && (
                      <span
                        title={s.freezeReason ?? undefined}
                        className="px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400"
                      >
                        Muzlatilgan{s.frozenUntil ? ` · ${s.frozenUntil} gacha` : ""}
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right whitespace-nowrap">
                    {s.status === "FROZEN" ? (
                      <button
                        onClick={() => unfreeze(s)}
                        className="px-3 py-1.5 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-sky-600 mr-2"
                      >
                        Ochish
                      </button>
                    ) : (
                      s.status !== "EXPIRED" && (
                        <button
                          onClick={() => freeze(s)}
                          className="px-3 py-1.5 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-sky-600 mr-2"
                        >
                          Muzlatish
                        </button>
                      )
                    )}
                    <button
                      onClick={() => remind(s)}
                      className="px-3 py-1.5 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-[hsl(var(--primary))] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      Eslatma
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
