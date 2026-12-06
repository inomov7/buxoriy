"use client";

import Link from "next/link";
import { usePersistentState } from "@/lib/use-persistent-state";
import { useState, useEffect } from "react";
import { 
  Users, 
  Search, 
  Phone, 
  GraduationCap, 
  CreditCard, 
  AlertCircle, 
  CheckCircle, 
  Clock,
  Loader2
} from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";

interface CallCenterStudent {
  id: string;
  fullName: string;
  phone: string;
  parentPhone?: string;
  groupName: string;
  courseName: string;
  teacherName: string;
  operatorName?: string | null;
  subscription: { active: boolean; daysLeft: number | null; endDate: string } | null;
  status: "ACTIVE" | "DEBTOR" | "FROZEN";
}

export default function CallCenterStudentsPage() {
  const [students, setStudents] = useState<CallCenterStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("cc-students:searchQuery", "");

  useEffect(() => {
    fetch("/api/v1/owner/students")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setStudents(data);
        }
      })
      .catch((err) => console.error("Fetch students error:", err))
      .finally(() => setLoading(false));
  }, []);

  const filtered = students.filter(
    (s) =>
      s.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.phone.includes(searchQuery) ||
      (s.parentPhone && s.parentPhone.includes(searchQuery)) ||
      s.groupName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
          O&apos;quvchilar Ma&apos;lumotnomasi
        </h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Ota-onalar va o&apos;quvchilar qo&apos;ng&apos;iroq qilganda tezkor ma&apos;lumot topish (balans, guruh, ustoz)
        </p>
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
          <input
            type="text"
            placeholder="O'quvchi ismi, o'zining yoki ota-onasining telefon raqami..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
          />
        </div>
      </div>

      {/* Cards List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((s) => (
          <div
            key={s.id}
            className="p-5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm hover:shadow-md transition-all space-y-3"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-base text-[hsl(var(--foreground))]">
                  <Link href={`/call-center/students/${s.id}`} className="hover:text-[hsl(var(--primary))] hover:underline">
                    {s.fullName}
                  </Link>
                </h3>
                <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-[hsl(var(--muted))] text-[hsl(var(--foreground))] font-semibold">
                  {s.groupName}
                </span>
              </div>

              {s.status === "DEBTOR" ? (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400">
                  Qarzdor
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                  Faol
                </span>
              )}
            </div>

            <div className="space-y-1.5 text-xs text-[hsl(var(--muted-foreground))] pt-2 border-t border-[hsl(var(--border))]">
              <div className="flex items-center justify-between">
                <span>O&apos;quvchi telefoni:</span>
                <a href={`tel:${s.phone}`} className="font-mono font-semibold text-[hsl(var(--primary))] hover:underline">
                  {s.phone}
                </a>
              </div>

              {s.parentPhone && (
                <div className="flex items-center justify-between">
                  <span>Ota-onasi:</span>
                  <a href={`tel:${s.parentPhone}`} className="font-mono font-semibold text-[hsl(var(--primary))] hover:underline">
                    {s.parentPhone}
                  </a>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span>Kurs:</span>
                <span className="font-medium text-[hsl(var(--foreground))]">{s.courseName}</span>
              </div>

              <div className="flex items-center justify-between">
                <span>O&apos;qituvchi:</span>
                <span className="font-medium text-[hsl(var(--foreground))]">{s.teacherName}</span>
              </div>

              <div className="flex items-center justify-between">
                <span>Operator:</span>
                <span className="font-medium text-[hsl(var(--foreground))]">{s.operatorName ?? "—"}</span>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span>Abonement:</span>
                {/* Abonement holati (API balans emas, abonement muddatini beradi) */}
                <span
                  className={`font-bold ${
                    !s.subscription
                      ? "text-[hsl(var(--muted-foreground))]"
                      : s.subscription.active
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                  }`}
                >
                  {!s.subscription
                    ? "Yo‘q"
                    : s.subscription.active
                      ? `${s.subscription.daysLeft ?? 0} kun qoldi`
                      : `Tugagan (${new Date(s.subscription.endDate).toLocaleDateString("ru-RU")})`}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
