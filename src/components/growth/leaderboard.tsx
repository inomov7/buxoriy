"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Trophy, Loader2, Crown } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { cn } from "@/lib/utils";
import { api, errText, Panel, Avatar, inputCls } from "./common";

interface Row {
  studentId: string;
  name: string;
  avatar: string | null;
  xp: number;
}

interface Data {
  groups: { id: string; name: string; course: string }[];
  groupId?: string;
  period?: string;
  rows: Row[];
}

const PERIODS = [
  { id: "week", label: "Shu hafta" },
  { id: "month", label: "Shu oy" },
  { id: "all", label: "Hammasi" },
];

const MEDALS = ["text-amber-500", "text-slate-400", "text-orange-600"];

/** Guruhlar bo'yicha ball reytingi (o'quvchilar ilovada ham ko'radi). */
export function Leaderboard({ studentHref }: { studentHref: string }) {
  const [groupId, setGroupId] = useState("");
  const [period, setPeriod] = useState("week");
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (groupId) params.set("groupId", groupId);
      const res = await api<Data>(`/api/v1/staff/leaderboard?${params}`);
      setData(res);
      if (!groupId && res.groupId) setGroupId(res.groupId);
      setError(null);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, [groupId, period]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = data?.rows ?? [];
  const max = Math.max(1, ...rows.map((r) => r.xp));

  return (
    <div className="space-y-6">
      <PageHeader title="Reyting" description="O'quvchilar davomat, baho, test va mustaqil mashq uchun ball to'playdi">
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className={cn(inputCls, "w-56")} aria-label="Guruh">
          {data?.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </PageHeader>

      <div className="flex gap-1.5">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            onClick={() => setPeriod(p.id)}
            className={cn(
              "h-9 px-3.5 rounded-xl text-sm font-semibold cursor-pointer",
              period === p.id
                ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]"
                : "text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <Panel>
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : loading && !data ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--muted-foreground))]" />
          </div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))] py-6 text-center">Guruhda o&apos;quvchi yo&apos;q.</p>
        ) : (
          <ol className="space-y-1">
            {rows.map((r, i) => (
              <li key={r.studentId}>
                <Link
                  href={`${studentHref}/${r.studentId}`}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-[hsl(var(--muted))]/50"
                >
                  <span className="w-7 flex justify-center font-bold text-[hsl(var(--muted-foreground))]">
                    {i < 3 && r.xp > 0 ? <Crown className={cn("w-5 h-5", MEDALS[i])} /> : i + 1}
                  </span>
                  <Avatar name={r.name} src={r.avatar} />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm text-[hsl(var(--foreground))] truncate">{r.name}</div>
                    <div className="h-1.5 mt-1.5 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400" style={{ width: `${(r.xp / max) * 100}%` }} />
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 font-bold text-[hsl(var(--foreground))] w-20 justify-end">
                    <Trophy className="w-4 h-4 text-amber-500" />
                    {r.xp}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}
