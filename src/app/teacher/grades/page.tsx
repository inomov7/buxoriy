"use client";

import { useState, useEffect } from "react";
import { Star, Award, TrendingUp, Search, Loader2 } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";

interface GradeEntry {
  id: string;
  studentName: string;
  groupName: string;
  topic: string;
  grade: number;
  maxGrade: number;
  date: string;
  type: "EXAM" | "HOMEWORK" | "CLASSWORK";
}

export default function TeacherGradesPage() {
  const [grades, setGrades] = useState<GradeEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/teacher/grades")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setGrades(data);
        }
      })
      .catch((err) => console.error("Fetch grades error:", err))
      .finally(() => setLoading(false));
  }, []);

  const totalGrades = grades.length;
  const avgGrade =
    totalGrades > 0
      ? (grades.reduce((acc, g) => acc + (g.grade / (g.maxGrade || 100)) * 100, 0) / totalGrades).toFixed(1)
      : "0";
  const excellentCount = grades.filter((g) => g.grade / (g.maxGrade || 100) >= 0.9).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          Baholar Jurnali & Natijalar
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Imtihon, sinov testi va uyga vazifalar baholari arxivi
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="O'rtacha baho ko'rsatkichi"
          value={`${avgGrade} / 100`}
          changeLabel="barcha topshiriqlar bo'yicha"
          icon={Star}
          iconColor="text-amber-500"
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
        <StatCard
          title="A'lochi baholar (90%+)"
          value={`${excellentCount} ta`}
          changeLabel={totalGrades > 0 ? `${Math.round((excellentCount / totalGrades) * 100)}% ulush` : undefined}
          icon={Award}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
        <StatCard
          title="Jami baholangan topshiriqlar"
          value={`${totalGrades} ta`}
          icon={TrendingUp}
          iconColor="text-blue-500"
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
      </div>

      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[hsl(var(--muted))]/60 text-xs uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
              <tr>
                <th className="px-6 py-4 font-semibold">O&apos;quvchi</th>
                <th className="px-6 py-4 font-semibold">Guruh</th>
                <th className="px-6 py-4 font-semibold">Mavzu / Topshiriq</th>
                <th className="px-6 py-4 font-semibold">Turi</th>
                <th className="px-6 py-4 font-semibold">Baho</th>
                <th className="px-6 py-4 font-semibold">Sana</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {grades.map((g) => (
                <tr key={g.id} className="hover:bg-[hsl(var(--muted))]/30 transition-colors">
                  <td className="px-6 py-4 font-semibold text-[hsl(var(--foreground))]">
                    {g.studentName}
                  </td>
                  <td className="px-6 py-4 font-mono text-xs text-[hsl(var(--muted-foreground))]">
                    {g.groupName}
                  </td>
                  <td className="px-6 py-4 text-xs font-medium text-[hsl(var(--foreground))]">
                    {g.topic}
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-[11px] px-2.5 py-0.5 rounded-md bg-[hsl(var(--muted))] font-semibold text-[hsl(var(--foreground))]">
                      {g.type === "EXAM" ? "Imtihon" : g.type === "HOMEWORK" ? "Uyga vazifa" : "Sinf ishi"}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
                    {g.grade} / {g.maxGrade}
                  </td>
                  <td className="px-6 py-4 text-xs text-[hsl(var(--muted-foreground))]">
                    {g.date}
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
