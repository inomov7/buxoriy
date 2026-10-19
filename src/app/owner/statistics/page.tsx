"use client";

import { useState, useEffect } from "react";
import { 
  BarChart3, 
  TrendingUp, 
  Users, 
  Target, 
  DollarSign, 
  GraduationCap, 
  Calendar,
  Layers,
  Loader2
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";

interface StatisticsData {
  totalStudents: number;
  activeStudents: number;
  totalRevenue: number;
  avgLtv: number;
  retentionRate: string;
  totalLeads: number;
  academic: {
    avgAttendance: string;
    avgScore: string;
    homeworkRate: string;
  };
  marketingBreakdown: Array<{
    channel: string;
    leads: number;
    conv: string;
    convertedCount: number;
  }>;
}

export default function StatisticsPage() {
  const [data, setData] = useState<StatisticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/owner/statistics")
      .then((res) => res.json())
      .then((json) => {
        if (!json.error) {
          setData(json);
        }
      })
      .catch((err) => console.error("Error fetching statistics:", err))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(var(--primary))]" />
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Statistika va tahlillar yuklanmoqda...
        </p>
      </div>
    );
  }

  const academicItems = [
    { 
      label: "O'rtacha guruh davomati", 
      val: `${data?.academic?.avgAttendance || 0}%`, 
      color: "bg-emerald-500",
      numeric: parseFloat(data?.academic?.avgAttendance || "0")
    },
    { 
      label: "Uyga vazifa topshirilish darajasi", 
      val: data?.academic?.homeworkRate || "0%", 
      color: "bg-blue-500",
      numeric: parseFloat((data?.academic?.homeworkRate || "0").replace("%", ""))
    },
    { 
      label: "O'rtacha o'zlashtirish ko'rsatkichi", 
      val: `${data?.academic?.avgScore || 0}%`, 
      color: "bg-purple-500",
      numeric: parseFloat(data?.academic?.avgScore || "0")
    },
  ];

  const marketingChannels = data?.marketingBreakdown || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          Tizim Statistikasi & Tahlillar
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Markaz o&apos;sish sur&apos;atlari, moliyaviy tushumlar va akademik samaradorlik (PostgreSQL)
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="O'quvchilar saqlanish foizi"
          value={`${data?.retentionRate || 0}%`}
          changeLabel="Faol o'quvchilar ulushi"
          icon={Users}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
        <StatCard
          title="O'rtacha o'quvchi xarajati (LTV)"
          value={`${(data?.avgLtv || 0).toLocaleString("uz-UZ")} so'm`}
          icon={DollarSign}
          iconColor="text-blue-500"
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
        <StatCard
          title="Jami tushum"
          value={`${(data?.totalRevenue || 0).toLocaleString("uz-UZ")} so'm`}
          icon={TrendingUp}
          iconColor="text-purple-500"
          iconBg="bg-purple-50 dark:bg-purple-950/40"
        />
        <StatCard
          title="Jami leadlar soni"
          value={`${data?.totalLeads || 0} ta`}
          icon={Target}
          iconColor="text-amber-500"
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
      </div>

      {/* Analytics Breakdown Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4">
          <h3 className="font-bold text-base text-[hsl(var(--foreground))]">
            Akademik Ko&apos;rsatkichlar
          </h3>
          <div className="space-y-4 text-sm">
            {academicItems.map((item, i) => (
              <div key={i} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-[hsl(var(--muted-foreground))]">{item.label}</span>
                  <span className="font-bold text-[hsl(var(--foreground))]">{item.val}</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${item.color}`}
                    style={{ width: `${Math.min(100, Math.max(0, item.numeric))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4">
          <h3 className="font-bold text-base text-[hsl(var(--foreground))]">
            Marketing & Lead Konversiyasi
          </h3>
          <div className="space-y-3 text-sm">
            {marketingChannels.length === 0 ? (
              <div className="p-4 rounded-xl bg-[hsl(var(--muted))]/40 text-center text-xs text-[hsl(var(--muted-foreground))]">
                Hozircha marketing kanallari bo&apos;yicha ma&apos;lumot mavjud emas
              </div>
            ) : (
              marketingChannels.map((row, i) => (
                <div key={i} className="p-3 rounded-xl bg-[hsl(var(--muted))]/50 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-[hsl(var(--foreground))]">{row.channel}</div>
                    <div className="text-[hsl(var(--muted-foreground))]">
                      {row.leads} ta lead • {row.convertedCount} ta o&apos;quvchiga aylangan
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-emerald-600 dark:text-emerald-400">{row.conv}</div>
                    <div className="text-[10px] text-[hsl(var(--muted-foreground))]">konversiya</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
