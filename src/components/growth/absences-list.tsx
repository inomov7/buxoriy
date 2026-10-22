"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarX, Loader2, Check, Phone } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, ago, Panel, Pill, btnGhost } from "./common";

interface Notice {
  id: string;
  studentId: string;
  studentName: string;
  phone: string;
  groupName: string;
  date: string;
  reason: string;
  status: "NEW" | "SEEN";
  createdAt: string;
}

/** O'quvchilarning "darsga kela olmayman" xabarlari. */
export function AbsencesList({ studentHref }: { studentHref: string }) {
  const toast = useStableToast();
  const [onlyNew, setOnlyNew] = useState(true);
  const [items, setItems] = useState<Notice[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api<Notice[]>(`/api/v1/staff/absences${onlyNew ? "?status=NEW" : ""}`));
    } catch (e) {
      toast.error(errText(e));
      setItems([]);
    }
  }, [onlyNew, toast]);

  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);

  const markSeen = async (n: Notice) => {
    setBusy(n.id);
    try {
      await api(`/api/v1/staff/absences/${n.id}`, { method: "PATCH" });
      setItems((list) =>
        onlyNew ? (list ?? []).filter((x) => x.id !== n.id) : (list ?? []).map((x) => (x.id === n.id ? { ...x, status: "SEEN" } : x))
      );
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Kela olmayman" description="O'quvchilar ilovadan darsga kela olmasligini oldindan xabar qiladi">
        <div className="flex gap-1.5">
          {[
            { v: true, l: "Yangilar" },
            { v: false, l: "Hammasi" },
          ].map((o) => (
            <button
              key={o.l}
              onClick={() => setOnlyNew(o.v)}
              className={cn(
                "h-9 px-3.5 rounded-xl text-sm font-semibold cursor-pointer",
                onlyNew === o.v
                  ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]"
                  : "text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"
              )}
            >
              {o.l}
            </button>
          ))}
        </div>
      </PageHeader>

      <Panel>
        {items === null ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--muted-foreground))]" />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<CalendarX className="w-8 h-8 text-[hsl(var(--muted-foreground))]" />}
            title={onlyNew ? "Yangi xabar yo'q" : "Xabarlar yo'q"}
            description="O'quvchi ilovada «Kela olmayman» tugmasini bossa, shu yerda ko'rinadi."
          />
        ) : (
          <ul className="divide-y divide-[hsl(var(--border))]">
            {items.map((n) => (
              <li key={n.id} className="flex flex-col sm:flex-row sm:items-center gap-3 py-3.5">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`${studentHref}/${n.studentId}`} className="font-semibold text-[hsl(var(--foreground))] hover:underline">
                      {n.studentName}
                    </Link>
                    <Pill tone="violet">{n.groupName}</Pill>
                    <Pill tone={n.status === "NEW" ? "amber" : "green"}>{n.status === "NEW" ? "Yangi" : "Ko'rilgan"}</Pill>
                  </div>
                  <p className="text-sm text-[hsl(var(--foreground))] mt-1">
                    <span className="font-medium">{fmtDate(n.date)} darsi:</span> {n.reason}
                  </p>
                  <div className="flex items-center gap-3 text-xs text-[hsl(var(--muted-foreground))] mt-1">
                    <a href={`tel:${n.phone}`} className="inline-flex items-center gap-1 hover:underline">
                      <Phone className="w-3 h-3" />
                      {n.phone}
                    </a>
                    <span>{ago(n.createdAt)}</span>
                  </div>
                </div>
                {n.status === "NEW" && (
                  <button onClick={() => markSeen(n)} disabled={busy === n.id} className={btnGhost}>
                    {busy === n.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    Ko&apos;rildi
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
