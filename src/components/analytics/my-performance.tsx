"use client";

import { useEffect, useState } from "react";
import { Award, Star } from "lucide-react";
import { api, Pill } from "@/components/growth/common";
import { scoreTone, type TeacherScore } from "@/components/analytics/teacher-performance";

interface Data {
  performance: TeacherScore | null;
  ratings: {
    average: number | null;
    count: number;
    distribution: { value: number; count: number }[];
    comments: { score: number | null; text: string | null; month: string }[];
    hiddenComments: boolean;
  };
}

/** Ustoz paneli: o‘z samaradorlik balli va o‘quvchilar bahosi (izohlar anonim). */
export function MyPerformance() {
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    api<Data>("/api/v1/teacher/performance").then(setData).catch(() => setData(null));
  }, []);
  if (!data) return null;
  const p = data.performance;
  const r = data.ratings;
  const max = Math.max(1, ...r.distribution.map((d) => d.count));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <Award className="w-5 h-5 text-[hsl(var(--primary))]" /> Mening ko‘rsatkichlarim (90 kun)
          </h3>
          <Pill tone={scoreTone(p?.score ?? null)}>{p?.score ?? "—"} ball</Pill>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          {[
            ["Davomat", p?.attendance === null || !p ? "—" : `${p.attendance}%`],
            ["O‘rtacha baho", p?.avgGrade ?? "—"],
            ["O‘quvchini saqlab qolish", p?.retention === null || !p ? "—" : `${p.retention}%`],
            ["O‘tilgan darslar", p?.lessons ?? 0],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-xl bg-[hsl(var(--muted))] p-3">
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{k}</p>
              <p className="font-semibold">{v}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="flex items-center justify-between mb-4">
          <h3 className="flex items-center gap-2 font-semibold">
            <Star className="w-5 h-5 text-amber-500" /> O‘quvchilar bahosi
          </h3>
          <span className="text-sm">{r.average === null ? "Hali baho yo‘q" : `${r.average} / 5 · ${r.count} ta`}</span>
        </div>
        {r.count > 0 && (
          <div className="space-y-1 mb-3">
            {r.distribution.map((d) => (
              <div key={d.value} className="flex items-center gap-2 text-xs">
                <span className="w-3">{d.value}</span>
                <div className="flex-1 h-2 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                  <div className="h-full bg-amber-400" style={{ width: `${(d.count / max) * 100}%` }} />
                </div>
                <span className="w-6 text-right text-[hsl(var(--muted-foreground))]">{d.count}</span>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-2 max-h-48 overflow-y-auto">
          {r.comments.map((c, i) => (
            <p key={i} className="text-sm rounded-xl bg-[hsl(var(--muted))] px-3 py-2">
              {c.text} <span className="text-[11px] text-[hsl(var(--muted-foreground))]">· {c.score}★ · {c.month}</span>
            </p>
          ))}
          {r.hiddenComments && <p className="text-xs text-[hsl(var(--muted-foreground))]">Izohlar 3 va undan ko‘p baho yig‘ilganda ko‘rinadi (anonimlik uchun).</p>}
        </div>
      </div>
    </div>
  );
}
