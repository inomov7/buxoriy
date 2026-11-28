"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { StatCard } from "@/components/shared/stat-card";
import { MOBILE_APP_CONNECTED } from "@/lib/app-status";
import {
  Users,
  UserCheck,
  GraduationCap,
  Layers,
  Target,
  BookOpen,
  Banknote,
  TrendingUp,
  Clock,
  CalendarClock,
  ArrowUpRight,
  ArrowDownRight,
  Loader2,
  Video,
  Radio,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from "recharts";

export default function OwnerDashboard() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeRooms, setActiveRooms] = useState<any[]>([]);

  useEffect(() => {
    fetch("/api/v1/owner/dashboard")
      .then((res) => res.json())
      .then((data) => {
        if (!data.error) setStats(data);
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));

    const fetchLive = () => {
      fetch("/api/v1/livekit/room-status")
        .then((res) => res.json())
        .then((data) => {
          if (data?.activeRooms && Array.isArray(data.activeRooms)) {
            setActiveRooms(data.activeRooms);
          } else {
            setActiveRooms([]);
          }
        })
        .catch(() => {});
    };

    // Jonli darslar mobil ilova bilan ishlaydi — ilova ulanmaguncha so‘ralmaydi
    if (!MOBILE_APP_CONNECTED) return;
    fetchLive();
    const interval = setInterval(fetchLive, 4000);
    return () => clearInterval(interval);
  }, []);

  const totalStudents = stats?.totalStudents ?? 0;
  const activeStudents = stats?.activeStudents ?? 0;
  const totalTeachers = stats?.totalTeachers ?? 0;
  const activeGroups = stats?.activeGroups ?? 0;
  const totalLeads = stats?.totalLeads ?? 0;
  const money = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${v.toLocaleString("uz-UZ")} so'm`);
  const showMoney = stats?.showMoney !== false;
  const totalRevenue = money(stats?.totalRevenue);
  const monthlyRevenue = money(stats?.monthlyRevenue);
  const debtAmount = money(stats?.debtAmount);
  const leadSourceData = stats?.leadSourceData ?? [];
  const recentStudents = stats?.recentStudents ?? [];
  const recentPayments = stats?.recentPayments ?? [];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Greeting */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--foreground))]">
            Assalomu alaykum! 👋
          </h1>
          <p className="text-[hsl(var(--muted-foreground))] mt-1">
            Bugungi umumiy ko&apos;rsatkichlar (PostgreSQL)
          </p>
        </div>

        {activeRooms.length > 0 && (
          <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold animate-pulse">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
            <span>Hozirda {activeRooms.length} ta dars jonli efirda!</span>
          </div>
        )}
      </div>

      {/* Active Live Streams Card (if any are broadcasting) */}
      {activeRooms.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl border border-rose-500/30 bg-gradient-to-r from-rose-500/10 via-rose-500/5 to-transparent backdrop-blur-sm space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-rose-600 dark:text-rose-400">
              <Radio className="w-4 h-4 animate-pulse" />
              <span>Aktiv Jonli Darslar (O&apos;qituvchi efirda)</span>
            </div>
            <span className="text-xs text-[hsl(var(--muted-foreground))]">
              Admin kuzatuvi va darsga qo&apos;shilish
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeRooms.map((room) => (
              <div
                key={room.id || room.room}
                className="p-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] flex items-center justify-between gap-3 shadow-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[hsl(var(--foreground))] truncate">
                      {room.groupName || room.room}
                    </span>
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
                  </div>
                  <p className="text-xs text-[hsl(var(--muted-foreground))] truncate mt-0.5">
                    Ustoz: {room.teacherName}
                  </p>
                </div>

                <Link
                  href={`/owner/live/${encodeURIComponent(room.room)}`}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all whitespace-nowrap cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Ulanish</span>
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 stagger-children">
        <StatCard
          title="Jami o'quvchilar"
          value={totalStudents.toString()}
          icon={Users}
          iconColor="text-blue-600 dark:text-blue-400"
          iconBg="bg-blue-100 dark:bg-blue-900/30"
        />
        <StatCard
          title="Faol o'quvchilar"
          value={activeStudents.toString()}
          icon={UserCheck}
          iconColor="text-emerald-600 dark:text-emerald-400"
          iconBg="bg-emerald-100 dark:bg-emerald-900/30"
        />
        <StatCard
          title="O'qituvchilar"
          value={totalTeachers.toString()}
          icon={GraduationCap}
          iconColor="text-purple-600 dark:text-purple-400"
          iconBg="bg-purple-100 dark:bg-purple-900/30"
        />
        <StatCard
          title="Faol guruhlar"
          value={activeGroups.toString()}
          icon={Layers}
          iconColor="text-orange-600 dark:text-orange-400"
          iconBg="bg-orange-100 dark:bg-orange-900/30"
        />
        <StatCard
          title="Yangi leadlar"
          value={totalLeads.toString()}
          icon={Target}
          iconColor="text-rose-600 dark:text-rose-400"
          iconBg="bg-rose-100 dark:bg-rose-900/30"
        />
      </div>

      {/* Financial Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <StatCard
          title="Bugungi darslar"
          value={activeGroups.toString()}
          icon={BookOpen}
          iconColor="text-indigo-600 dark:text-indigo-400"
          iconBg="bg-indigo-100 dark:bg-indigo-900/30"
        />
        {showMoney && (
        <StatCard
          title="Jami tushum"
          value={totalRevenue}
          icon={Banknote}
          iconColor="text-emerald-600 dark:text-emerald-400"
          iconBg="bg-emerald-100 dark:bg-emerald-900/30"
        />
        )}
        {showMoney && (
        <StatCard
          title="Shu oy tushum"
          value={monthlyRevenue}
          icon={TrendingUp}
          iconColor="text-teal-600 dark:text-teal-400"
          iconBg="bg-teal-100 dark:bg-teal-900/30"
        />
        )}
        {stats?.debtAmount !== null && (
        <StatCard
          title={`Qarzdorlik${stats?.debtorsCount ? ` (${stats.debtorsCount} kishi)` : ""}`}
          value={debtAmount}
          icon={Clock}
          iconColor="text-amber-600 dark:text-amber-400"
          iconBg="bg-amber-100 dark:bg-amber-900/30"
        />
        )}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Revenue Chart */}
        {showMoney && (
        <div className="lg:col-span-2 p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-base font-semibold text-[hsl(var(--foreground))]">
                Oylik tushum
              </h3>
              <p className="text-sm text-[hsl(var(--muted-foreground))]">
                {new Date().getFullYear()}-yil oylari bo&apos;yicha
              </p>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={stats?.monthlyRevenueData || []}>
              <defs>
                <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(230, 80%, 56%)" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="hsl(230, 80%, 56%)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${(v / 1000000).toFixed(0)}M`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "12px",
                  fontSize: "13px",
                }}
                formatter={(value: any) => [`${(Number(value) / 1000000).toFixed(1)}M so'm`, "Tushum"]}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke="hsl(230, 80%, 56%)"
                strokeWidth={2.5}
                fill="url(#revenueGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        )}

        {/* Lead Sources Pie */}
        <div className={`p-6 ${showMoney ? "" : "lg:col-span-3"} rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]`}>
          <h3 className="text-base font-semibold text-[hsl(var(--foreground))] mb-6">
            Lead manbalari
          </h3>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie
                data={leadSourceData}
                cx="50%"
                cy="50%"
                innerRadius={55}
                outerRadius={80}
                paddingAngle={4}
                dataKey="value"
              >
                {leadSourceData.map((entry: any, index: number) => (
                  <Cell key={index} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "12px",
                  fontSize: "13px",
                }}
                formatter={(value: any) => [`${value}%`, ""]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="space-y-2 mt-4">
            {leadSourceData.map((item: any) => (
              <div key={item.name} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2">
                  <div
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-[hsl(var(--muted-foreground))]">{item.name}</span>
                </div>
                <span className="font-medium text-[hsl(var(--foreground))]">{item.value}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Course Revenue Bar Chart */}
      {showMoney && (
      <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <h3 className="text-base font-semibold text-[hsl(var(--foreground))] mb-6">
          Kurslar bo&apos;yicha tushum
        </h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={stats?.courseRevenueData || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => `${(v / 1000000).toFixed(0)}M`}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "12px",
                fontSize: "13px",
              }}
              formatter={(value: any) => [`${(Number(value) / 1000000).toFixed(1)}M so'm`, "Tushum"]}
            />
            <Bar dataKey="value" fill="hsl(230, 80%, 56%)" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      )}

      {/* Recent Tables Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Students */}
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-[hsl(var(--foreground))]">
              Yangi o&apos;quvchilar
            </h3>
            <button className="text-sm text-[hsl(var(--primary))] hover:underline font-medium">
              Barchasini ko&apos;rish
            </button>
          </div>
          <div className="space-y-3">
            {recentStudents.map((student: any, i: number) => (
              <div
                key={i}
                className="flex items-center justify-between p-3 rounded-xl hover:bg-[hsl(var(--accent))] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg gradient-primary flex items-center justify-center flex-shrink-0">
                    <span className="text-white text-xs font-bold">
                      {student.name.split(" ").map((n: string) => n[0]).join("")}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[hsl(var(--foreground))]">
                      {student.name}
                    </p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      {student.course}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span className={`text-xs font-medium px-2 py-1 rounded-lg ${
                    student.status === "Faol"
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                      : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                  }`}>
                    {student.status}
                  </span>
                  <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
                    {student.date}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Payments */}
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-[hsl(var(--foreground))]">
              Oxirgi to&apos;lovlar
            </h3>
            <button className="text-sm text-[hsl(var(--primary))] hover:underline font-medium">
              Barchasini ko&apos;rish
            </button>
          </div>
          <div className="space-y-3">
            {recentPayments.map((payment: any, i: number) => (
              <div
                key={i}
                className="flex items-center justify-between p-3 rounded-xl hover:bg-[hsl(var(--accent))] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    payment.status === "Muvaffaqiyatli"
                      ? "bg-emerald-100 dark:bg-emerald-900/30"
                      : payment.status === "Qisman"
                        ? "bg-amber-100 dark:bg-amber-900/30"
                        : "bg-gray-100 dark:bg-gray-800"
                  }`}>
                    {payment.status === "Muvaffaqiyatli" ? (
                      <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    ) : payment.status === "Qisman" ? (
                      <ArrowDownRight className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    ) : (
                      <Clock className="w-4 h-4 text-gray-500" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[hsl(var(--foreground))]">
                      {payment.student}
                    </p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      {payment.course}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-[hsl(var(--foreground))]">
                    {payment.amount} so&apos;m
                  </p>
                  <span className={`text-xs font-medium ${
                    payment.status === "Muvaffaqiyatli"
                      ? "text-emerald-600 dark:text-emerald-400"
                      : payment.status === "Qisman"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-gray-500"
                  }`}>
                    {payment.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Subscription Alert */}
      {(stats?.expiringSoon ?? 0) > 0 && (
      <div className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800">
        <div className="flex items-start gap-3">
          <CalendarClock className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Muddati tugayotgan abonementlar
            </h3>
            <p className="text-sm text-amber-700 dark:text-amber-400 mt-1">
              {stats?.expiringSoon} ta o&apos;quvchining abonementi 3 kun ichida tugaydi.{" "}
              <a href="/owner/debtors" className="underline font-medium">Qarzdorlar va eslatmalar</a>
            </p>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
