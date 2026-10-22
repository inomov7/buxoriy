"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { Users, Search, Star, ClipboardCheck, BookOpen, Loader2 } from "lucide-react";

interface TeacherStudent {
  id: string;
  name: string;
  groupName: string;
  averageGrade: number;
  attendanceRate: number;
  homeworkRate: number;
}

export default function TeacherStudentsPage() {
  const [students, setStudents] = useState<TeacherStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetch("/api/v1/teacher/students")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setStudents(data);
        }
      })
      .catch((err) => console.error("Fetch teacher students error:", err))
      .finally(() => setLoading(false));
  }, []);

  const filtered = students.filter(
    (s) =>
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.groupName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          Mening O&apos;quvchilarim
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Siz o&apos;qitayotgan o&apos;quvchilar reytingi, davomat ko&apos;rsatkichlari va uyga vazifalar nazorati
        </p>
      </div>

      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="O'quvchi ismi yoki guruhi bo'yicha qidirish..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[hsl(var(--muted))]/60 text-xs uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
              <tr>
                <th className="px-6 py-4 font-semibold">O&apos;quvchi ismi</th>
                <th className="px-6 py-4 font-semibold">Guruh</th>
                <th className="px-6 py-4 font-semibold">O&apos;rtacha ball</th>
                <th className="px-6 py-4 font-semibold">Davomat</th>
                <th className="px-6 py-4 font-semibold">Uyga vazifa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-[hsl(var(--muted))]/30 transition-colors">
                  <td className="px-6 py-4 font-semibold text-[hsl(var(--foreground))]">
                    <Link
                      href={`/teacher/students/${s.id}`}
                      className="hover:text-[hsl(var(--primary))] hover:underline"
                      title="O'sish profili: ball, hisobot, sertifikatlar"
                    >
                      {s.name}
                    </Link>
                  </td>
                  <td className="px-6 py-4">
                    <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-[hsl(var(--muted))] font-semibold text-[hsl(var(--foreground))]">
                      {s.groupName}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-bold text-emerald-600 dark:text-emerald-400">
                    ★ {s.averageGrade}
                  </td>
                  <td className="px-6 py-4 text-xs font-semibold text-blue-600 dark:text-blue-400">
                    {s.attendanceRate}%
                  </td>
                  <td className="px-6 py-4 text-xs font-semibold text-purple-600 dark:text-purple-400">
                    {s.homeworkRate}% topshirilgan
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
