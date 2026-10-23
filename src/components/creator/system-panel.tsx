"use client";

import { useCallback, useEffect, useState } from "react";
import { DatabaseBackup, Download, Loader2, AlertTriangle } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { useStableToast, api, errText, fmtDate, Panel, btnPrimary, btnGhost } from "@/components/growth/common";

interface Backups {
  dir: string;
  backups: { file: string; size: number; createdAt: string }[];
  lastError: { at: string; message: string } | null;
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(2)} MB`;

/** Creator: bazaning kunlik zaxira nusxalari (har kuni avtomatik + qo‘lda). */
export function SystemPanel() {
  const toast = useStableToast();
  const [data, setData] = useState<Backups | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await api<Backups>("/api/v1/creator/backups"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async () => {
    setBusy(true);
    try {
      await api("/api/v1/creator/backups", { method: "POST" });
      toast.success("Zaxira nusxa olindi");
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Tizim" description="Ma’lumotlar bazasining zaxira nusxalari — har kuni tunda avtomatik olinadi, 14 kun saqlanadi">
        <button onClick={run} disabled={busy} className={btnPrimary}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <DatabaseBackup className="w-4 h-4" />}
          Hozir zaxira olish
        </button>
      </PageHeader>
      {data?.lastError && (
        <div className="flex items-start gap-3 p-4 rounded-2xl border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <div>
            <b>Oxirgi avtomatik zaxira olinmadi</b> ({fmtDate(data.lastError.at, true)}): {data.lastError.message}
          </div>
        </div>
      )}
      <Panel title="Zaxira nusxalar" icon={<DatabaseBackup className="w-4 h-4 text-violet-500" />}>
        {!data ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : data.backups.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali zaxira nusxa yo‘q. Papka: {data.dir}</p>
        ) : (
          <ul className="divide-y divide-[hsl(var(--border))]">
            {data.backups.map((b) => (
              <li key={b.file} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <div className="font-mono font-semibold">{b.file}</div>
                  <div className="text-xs text-[hsl(var(--muted-foreground))]">
                    {fmtDate(b.createdAt, true)} · {mb(b.size)}
                  </div>
                </div>
                <a href={`/api/v1/creator/backups/${b.file}`} className={btnGhost}>
                  <Download className="w-4 h-4" />
                  Yuklab olish
                </a>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
