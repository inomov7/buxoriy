"use client";

import { useState, useEffect } from "react";
import { 
  Layers, 
  Users, 
  Clock, 
  Calendar, 
  BookOpen, 
  ChevronRight,
  ClipboardCheck,
  Star,
  FileText,
  DoorOpen,
  Loader2
} from "lucide-react";
import Link from "next/link";

interface TeacherGroup {
  id: string;
  name: string;
  course: string;
  room: string;
  days: string;
  time: string;
  studentsCount: number;
  averageGrade: number;
  attendanceRate: number;
  nextLesson: string;
}

export default function TeacherGroupsPage() {
  const [groups, setGroups] = useState<TeacherGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/teacher/groups")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setGroups(data);
        }
      })
      .catch((err) => console.error("Fetch teacher groups error:", err))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          Mening Guruhlarim
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Siz dars berayotgan barcha faol guruhlar, jurnallar va o&apos;quvchilar tarkibi
        </p>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {groups.map((group) => (
          <div
            key={group.id}
            className="p-6 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm hover:shadow-md transition-all space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] font-bold text-[hsl(var(--foreground))]">
                  {group.name}
                </span>
                <h3 className="font-bold text-lg text-[hsl(var(--foreground))] mt-2">
                  {group.course}
                </h3>
              </div>

              <span className="text-xs px-2.5 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                Faol
              </span>
            </div>

            {/* Performance metrics */}
            <div className="grid grid-cols-3 gap-3 p-3 rounded-xl bg-[hsl(var(--muted))]/50 text-center">
              <div>
                <div className="text-xs text-[hsl(var(--muted-foreground))]">O&apos;quvchilar</div>
                <div className="text-sm font-bold text-[hsl(var(--foreground))] mt-0.5">
                  {group.studentsCount} nafar
                </div>
              </div>
              <div>
                <div className="text-xs text-[hsl(var(--muted-foreground))]">O&apos;rtacha ball</div>
                <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {group.averageGrade}
                </div>
              </div>
              <div>
                <div className="text-xs text-[hsl(var(--muted-foreground))]">Davomat</div>
                <div className="text-sm font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                  {group.attendanceRate}%
                </div>
              </div>
            </div>

            {/* Schedule details */}
            <div className="space-y-2 text-xs text-[hsl(var(--muted-foreground))]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" /> Kunlar:
                </span>
                <span className="font-medium text-[hsl(var(--foreground))]">{group.days}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> Dars vaqti:
                </span>
                <span className="font-mono font-medium text-[hsl(var(--foreground))]">{group.time}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <DoorOpen className="w-3.5 h-3.5" /> Dars xonasi:
                </span>
                <span className="font-medium text-[hsl(var(--foreground))]">{group.room}</span>
              </div>
            </div>

            {/* Actions */}
            <div className="pt-2 border-t border-[hsl(var(--border))] flex items-center justify-between gap-2">
              <Link
                href="/teacher/attendance"
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-[hsl(var(--foreground))] transition-colors"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                Davomat olish
              </Link>
              <Link
                href="/teacher/homework"
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl gradient-primary text-white text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                <FileText className="w-3.5 h-3.5" />
                Uyga vazifa
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
