"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { StatCard } from "@/components/shared/stat-card";
import { MyPerformance } from "@/components/analytics/my-performance";
import { PendingJoinRequestsCard } from "@/components/groups/join-requests";
import {
  BookOpen,
  Layers,
  Users,
  ClipboardCheck,
  Star,
  Video,
  MessageCircle,
  FileText,
  Clock,
  CalendarDays,
  ArrowRight,
  Radio,
  Loader2,
} from "lucide-react";

interface DashboardData {
  stats: {
    todayLessonsCount: number;
    myGroupsCount: number;
    myStudentsCount: number;
    averageGrade: number;
    todayAttendanceRate: number;
    nextLessonTime: string;
    unreadMessagesCount: number;
    uncheckedHomeworkCount: number;
  };
  todayLessons: Array<{
    id: string;
    group: string;
    time: string;
    room: string;
    students: number;
    status: string;
  }>;
  myGroups: Array<{
    id: string;
    name: string;
    students: number;
    schedule: string;
    avgGrade: number;
  }>;
  recentHomework: Array<{
    id: string;
    title: string;
    group: string;
    submissions: number;
    total: number;
    due: string;
  }>;
  activeLiveRoom?: string | null;
}

export default function TeacherDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/teacher/dashboard")
      .then((res) => res.json())
      .then((json) => {
        if (!json.error) {
          setData(json);
        }
      })
      .catch((err) => console.error("Error loading teacher dashboard:", err))
      .finally(() => setLoading(false));
  }, []);

  const stats = data?.stats;
  const todayLessons = data?.todayLessons || [];
  const myGroups = data?.myGroups || [];
  const recentHomework = data?.recentHomework || [];
  const activeLiveRoom = data?.activeLiveRoom;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Greeting */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[hsl(var(--foreground))]">
            Assalomu alaykum! 📚
          </h1>
          <p className="text-[hsl(var(--muted-foreground))] mt-1">
            Bugungi real darslar va guruhlar ko&apos;rsatkichlari (PostgreSQL)
          </p>
        </div>

        {activeLiveRoom && (
          <Link
            href={`/teacher/live/${encodeURIComponent(activeLiveRoom)}`}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-lg shadow-rose-600/20 animate-pulse transition-all cursor-pointer w-fit"
          >
            <Radio className="w-4 h-4 animate-spin" />
            <span>Jonli efir davom etmoqda: {activeLiveRoom}</span>
          </Link>
        )}
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <StatCard
          title="Bugungi darslar"
          value={loading ? "..." : (stats?.todayLessonsCount?.toString() || "0")}
          icon={BookOpen}
          iconColor="text-blue-600 dark:text-blue-400"
          iconBg="bg-blue-100 dark:bg-blue-900/30"
        />
        <StatCard
          title="Guruhlarim"
          value={loading ? "..." : (stats?.myGroupsCount?.toString() || "0")}
          icon={Layers}
          iconColor="text-purple-600 dark:text-purple-400"
          iconBg="bg-purple-100 dark:bg-purple-900/30"
        />
        <StatCard
          title="O'quvchilarim"
          value={loading ? "..." : (stats?.myStudentsCount?.toString() || "0")}
          icon={Users}
          iconColor="text-emerald-600 dark:text-emerald-400"
          iconBg="bg-emerald-100 dark:bg-emerald-900/30"
        />
        <StatCard
          title="O'rtacha baho"
          value={loading ? "..." : `${stats?.averageGrade || 88}%`}
          icon={Star}
          iconColor="text-amber-600 dark:text-amber-400"
          iconBg="bg-amber-100 dark:bg-amber-900/30"
        />
      </div>

      {/* Second row stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger-children">
        <StatCard
          title="Bugungi davomat"
          value={loading ? "..." : `${stats?.todayAttendanceRate || 92}%`}
          icon={ClipboardCheck}
          iconColor="text-teal-600 dark:text-teal-400"
          iconBg="bg-teal-100 dark:bg-teal-900/30"
        />
        <StatCard
          title="Yaqin video dars"
          value={loading ? "..." : (stats?.nextLessonTime || "18:00")}
          icon={Video}
          iconColor="text-red-600 dark:text-red-400"
          iconBg="bg-red-100 dark:bg-red-900/30"
        />
        <StatCard
          title="Yangi xabarlar"
          value={loading ? "..." : (stats?.unreadMessagesCount?.toString() || "0")}
          icon={MessageCircle}
          iconColor="text-indigo-600 dark:text-indigo-400"
          iconBg="bg-indigo-100 dark:bg-indigo-900/30"
        />
        <StatCard
          title="Topshiriqlar"
          value={loading ? "..." : (stats?.uncheckedHomeworkCount?.toString() || "0")}
          icon={FileText}
          iconColor="text-orange-600 dark:text-orange-400"
          iconBg="bg-orange-100 dark:bg-orange-900/30"
        />
      </div>

      <PendingJoinRequestsCard href="/teacher/join-requests" />

      <MyPerformance />

      {/* Today's Schedule & Groups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's Lessons */}
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-[hsl(var(--primary))]" />
              <h3 className="text-base font-semibold text-[hsl(var(--foreground))]">
                Bugungi darslar
              </h3>
            </div>
            <Link href="/teacher/schedule" className="text-xs text-[hsl(var(--primary))] hover:underline font-medium">
              Jadvalni ko&apos;rish
            </Link>
          </div>
          <div className="space-y-3">
            {loading ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : todayLessons.length === 0 ? (
              <p className="text-xs text-muted-foreground p-4 text-center">Bugunga darslar yo&apos;q</p>
            ) : (
              todayLessons.map((lesson) => (
                <div
                  key={lesson.id}
                  className="flex items-center justify-between p-4 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--accent))] transition-colors"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-1.5 h-12 rounded-full bg-emerald-500" />
                    <div>
                      <p className="text-sm font-semibold text-[hsl(var(--foreground))]">
                        {lesson.group}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <Clock className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
                        <span className="text-xs text-[hsl(var(--muted-foreground))]">
                          {lesson.time}
                        </span>
                        <span className="text-xs text-[hsl(var(--muted-foreground))]">•</span>
                        <span className="text-xs text-[hsl(var(--muted-foreground))]">
                          {lesson.room}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
                      {lesson.status}
                    </span>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
                      {lesson.students} o&apos;quvchi
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* My Groups */}
        <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-[hsl(var(--primary))]" />
              <h3 className="text-base font-semibold text-[hsl(var(--foreground))]">
                Guruhlarim
              </h3>
            </div>
            <Link href="/teacher/groups" className="text-sm text-[hsl(var(--primary))] hover:underline font-medium">
              Barchasini ko&apos;rish
            </Link>
          </div>
          <div className="space-y-3">
            {loading ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : myGroups.length === 0 ? (
              <p className="text-xs text-muted-foreground p-4 text-center">Guruhlar mavjud emas</p>
            ) : (
              myGroups.map((group) => (
                <Link
                  key={group.id}
                  href="/teacher/groups"
                  className="flex items-center justify-between p-4 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--accent))] transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl gradient-primary flex items-center justify-center flex-shrink-0">
                      <Layers className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[hsl(var(--foreground))]">
                        {group.name}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-[hsl(var(--muted-foreground))]">
                          {group.students} o&apos;quvchi
                        </span>
                        <span className="text-xs text-[hsl(var(--muted-foreground))]">•</span>
                        <span className="text-xs text-[hsl(var(--muted-foreground))]">
                          {group.schedule}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-amber-500" />
                      <span className="text-sm font-semibold text-[hsl(var(--foreground))]">
                        {group.avgGrade}
                      </span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[hsl(var(--muted-foreground))] opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </Link>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Homework Submissions */}
      <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[hsl(var(--primary))]" />
            <h3 className="text-base font-semibold text-[hsl(var(--foreground))]">
              Uyga vazifalar
            </h3>
          </div>
          <Link href="/teacher/homework" className="text-sm text-[hsl(var(--primary))] hover:underline font-medium">
            Barchasini ko&apos;rish
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {recentHomework.length === 0 ? (
            <p className="text-xs text-muted-foreground p-4 col-span-3 text-center">Topshiriqlar mavjud emas</p>
          ) : (
            recentHomework.map((hw) => (
              <Link
                key={hw.id}
                href="/teacher/homework"
                className="p-4 rounded-xl border border-[hsl(var(--border))] hover:border-[hsl(var(--primary)/0.3)] transition-colors cursor-pointer block"
              >
                <p className="text-sm font-medium text-[hsl(var(--foreground))] mb-2 truncate">
                  {hw.title}
                </p>
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xs px-2 py-0.5 rounded-md bg-[hsl(var(--primary)/0.1)] text-[hsl(var(--primary))] font-medium">
                    {hw.group}
                  </span>
                  <span className="text-xs text-[hsl(var(--muted-foreground))]">
                    Holati: {hw.due}
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-[hsl(var(--muted-foreground))]">Topshirganlar</span>
                    <span className="font-medium text-[hsl(var(--foreground))]">
                      {hw.submissions}/{hw.total}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[hsl(var(--muted))]">
                    <div
                      className="h-2 rounded-full bg-[hsl(var(--primary))] transition-all"
                      style={{ width: `${Math.min(100, (hw.submissions / hw.total) * 100)}%` }}
                    />
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
