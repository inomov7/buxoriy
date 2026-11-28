"use client";

import { useState, useEffect } from "react";
import { StatCard } from "@/components/shared/stat-card";
import { MyKpiCard } from "@/components/kpi/operator-kpi";
import {
  UserPlus,
  PhoneCall,
  PhoneOff,
  Clock,
  CreditCard,
  CheckCircle2,
  PhoneForwarded,
  ArrowRight,
  Loader2,
} from "lucide-react";

export default function CallCenterDashboard() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = (isInitial = false) => {
    if (isInitial) setLoading(true);
    fetch("/api/v1/call-center/dashboard")
      .then((res) => res.json())
      .then((data) => {
        if (!data.error) setStats(data);
      })
      .catch((err) => console.error("Call center dashboard fetch error:", err))
      .finally(() => {
        if (isInitial) setLoading(false);
      });
  };

  useEffect(() => {
    fetchStats(true);
    const interval = setInterval(() => fetchStats(false), 4000);
    return () => clearInterval(interval);
  }, []);

  const newLeadsCount = stats?.newLeadsCount ?? 0;
  const callbacksCount = stats?.callbacksCount ?? 0;
  const noAnswerCount = stats?.noAnswerCount ?? 0;
  const trialLessonCount = stats?.trialLessonCount ?? 0;
  const inProgressCount = stats?.inProgressCount ?? 0;
  const totalLeadsCount = stats?.totalLeadsCount ?? 0;
  const recentLeads = stats?.recentLeads ?? [];
  const todayCallbacks = stats?.todayCallbacks ?? [];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Greeting */}
      <div>
        <h1 className="text-2xl font-bold text-[hsl(var(--foreground))]">
          Assalomu alaykum! 📞
        </h1>
        <p className="text-[hsl(var(--muted-foreground))] mt-1">
          Bugungi ko&apos;rsatkichlaringiz (PostgreSQL)
        </p>
      </div>

      <MyKpiCard />

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 stagger-children">
        <StatCard
          title="Yangi leadlar"
          value={newLeadsCount.toString()}
          icon={UserPlus}
          iconColor="text-blue-600 dark:text-blue-400"
          iconBg="bg-blue-100 dark:bg-blue-900/30"
        />
        <StatCard
          title="Qayta qo'ng'iroqlar"
          value={callbacksCount.toString()}
          icon={PhoneForwarded}
          iconColor="text-purple-600 dark:text-purple-400"
          iconBg="bg-purple-100 dark:bg-purple-900/30"
        />
        <StatCard
          title="Ko'tarmaganlar"
          value={noAnswerCount.toString()}
          icon={PhoneOff}
          iconColor="text-orange-600 dark:text-orange-400"
          iconBg="bg-orange-100 dark:bg-orange-900/30"
        />
        <StatCard
          title="Sinov darslari"
          value={trialLessonCount.toString()}
          icon={Clock}
          iconColor="text-teal-600 dark:text-teal-400"
          iconBg="bg-teal-100 dark:bg-teal-900/30"
        />
        <StatCard
          title="Jarayonda"
          value={inProgressCount.toString()}
          icon={CreditCard}
          iconColor="text-amber-600 dark:text-amber-400"
          iconBg="bg-amber-100 dark:bg-amber-900/30"
        />
        <StatCard
          title="Jami leadlar"
          value={totalLeadsCount.toString()}
          icon={CheckCircle2}
          iconColor="text-emerald-600 dark:text-emerald-400"
          iconBg="bg-emerald-100 dark:bg-emerald-900/30"
        />
      </div>

      {/* Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's Callbacks */}
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-[hsl(var(--primary))]" />
              <h3 className="text-base font-semibold text-[hsl(var(--foreground))]">
                Bugungi qayta aloqalar
              </h3>
            </div>
            <span className="text-xs font-medium px-2 py-1 rounded-lg bg-[hsl(var(--primary)/0.1)] text-[hsl(var(--primary))]">
              {todayCallbacks.length} ta
            </span>
          </div>
          <div className="space-y-2">
            {todayCallbacks.map((callback: any, i: number) => (
              <div
                key={i}
                className="flex items-center justify-between p-3 rounded-xl hover:bg-[hsl(var(--accent))] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[hsl(var(--primary)/0.1)] flex items-center justify-center flex-shrink-0">
                    <PhoneCall className="w-4 h-4 text-[hsl(var(--primary))]" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[hsl(var(--foreground))]">
                      {callback.name}
                    </p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      {callback.course} • {callback.note}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[hsl(var(--primary))]">
                    {callback.time}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[hsl(var(--muted-foreground))] opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Leads */}
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[hsl(var(--primary))]" />
              <h3 className="text-base font-semibold text-[hsl(var(--foreground))]">
                So&apos;nggi leadlar
              </h3>
            </div>
            <button className="text-sm text-[hsl(var(--primary))] hover:underline font-medium">
              Barchasini ko&apos;rish
            </button>
          </div>
          <div className="space-y-2">
            {recentLeads.map((lead: any, i: number) => (
              <div
                key={i}
                className="flex items-center justify-between p-3 rounded-xl hover:bg-[hsl(var(--accent))] transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl gradient-primary flex items-center justify-center flex-shrink-0">
                    <span className="text-white text-xs font-bold">
                      {lead.name.split(" ").map((n: string) => n[0]).join("")}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[hsl(var(--foreground))]">
                      {lead.name}
                    </p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      {lead.source} • {lead.course}
                    </p>
                  </div>
                </div>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-lg ${lead.statusColor}`}>
                  {lead.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="p-5 rounded-2xl bg-[hsl(var(--primary)/0.05)] border border-[hsl(var(--primary)/0.1)]">
        <h3 className="text-sm font-semibold text-[hsl(var(--foreground))] mb-3">
          Tezkor harakatlar
        </h3>
        <div className="flex flex-wrap gap-2">
          {[
            { label: "Yangi lead qo'shish", icon: UserPlus },
            { label: "Qo'ng'iroq qilish", icon: PhoneCall },
            { label: "Qayta aloqa belgilash", icon: PhoneForwarded },
          ].map((action, i) => (
            <button
              key={i}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))] transition-colors"
            >
              <action.icon className="w-4 h-4" />
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
