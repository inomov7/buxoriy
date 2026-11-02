"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Award } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, Panel, Pill, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

export interface TeacherScore {
  teacherId: string;
  name: string;
  groups: number;
  students: number;
  lessons: number;
  attendance: number | null;
  avgGrade: number | null;
  retention: number | null;
  rating: number | null;
  ratingCount: number;
  score: number | null;
}

export const scoreTone = (s: number | null) => (s === null ? "muted" : s >= 80 ? "green" : s >= 60 ? "amber" : "red");
const pct = (v: number | null) => (v === null ? "—" : `${v}%`);

/** Ustozlar samaradorligi: davomat, baholar, o‘quvchini saqlab qolish va so‘rovnoma bahosi asosidagi ball. */
export function TeacherPerformance() {
  const toast = useStableToast();
  const [days, setDays] = useState(90);
  const [rows, setRows] = useState<TeacherScore[] | null>(null);

  const load = useCallback(async () => {
    try {
      setRows((await api<{ teachers: TeacherScore[] }>(`/api/v1/owner/teacher-performance?days=${days}`)).teachers);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [days, toast]);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader title="Ustozlar samaradorligi" description="Ball: davomat 30% · baholar 25% · o‘quvchini saqlab qolish 30% · o‘quvchilar bahosi 15%">
        <div className="flex gap-1">
          {[30, 90, 180].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={cn("px-3 h-9 rounded-xl text-sm border", days === d ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] border-transparent" : "border-[hsl(var(--border))]")}
            >
              {d} kun
            </button>
          ))}
        </div>
      </PageHeader>
      <Panel icon={<Award className="w-4 h-4" />} title="Reyting">
        {!rows ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Ustozlar yo‘q.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-[hsl(var(--muted-foreground))]">
                <tr>
                  {["#", "Ustoz", "Ball", "Davomat", "O‘rtacha baho", "Saqlab qolish", "O‘quvchilar bahosi", "Guruh / o‘quvchi", "Darslar"].map((h) => (
                    <th key={h} className="py-2 pr-3 font-medium whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((t, i) => (
                  <tr key={t.teacherId} className="border-t border-[hsl(var(--border))]">
                    <td className="py-2 pr-3 text-[hsl(var(--muted-foreground))]">{i + 1}</td>
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">{t.name}</td>
                    <td className="py-2 pr-3">
                      <Pill tone={scoreTone(t.score)}>{t.score ?? "—"}</Pill>
                    </td>
                    <td className="py-2 pr-3">{pct(t.attendance)}</td>
                    <td className="py-2 pr-3">{t.avgGrade ?? "—"}</td>
                    <td className="py-2 pr-3">{pct(t.retention)}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{t.rating === null ? "—" : `${t.rating} / 5 (${t.ratingCount})`}</td>
                    <td className="py-2 pr-3">
                      {t.groups} / {t.students}
                    </td>
                    <td className="py-2 pr-3">{t.lessons}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-3">Ma’lumoti yo‘q ko‘rsatkich hisobga olinmaydi; o‘quvchilar bahosi «So‘rovnomalar»dan olinadi.</p>
          </div>
        )}
      </Panel>
    </div>
  );
}
