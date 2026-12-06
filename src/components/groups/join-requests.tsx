"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { UserPlus, Check, X, Loader2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, ago, Panel, Pill, btnGhost, btnPrimary, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface JoinRequest {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  note: string | null;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
  group: { id: string; name: string; seats: string } | null;
  student: { id: string; name: string; phone: string; lastPayment: { amount: number; createdAt: string } | null } | null;
  requestedBy: string;
  decidedBy: string | null;
  canDecide: boolean;
}

const STATUS = {
  PENDING: ["Kutilmoqda", "amber"],
  APPROVED: ["Qo‘shildi", "green"],
  REJECTED: ["Rad etildi", "red"],
  CANCELLED: ["Bekor qilindi", "muted"],
} as const;
const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;

function useRequests(status?: string) {
  const toast = useStableToast();
  const [rows, setRows] = useState<JoinRequest[] | null>(null);
  const load = useCallback(async () => {
    try {
      setRows((await api<{ requests: JoinRequest[] }>(`/api/v1/staff/join-requests${status ? `?status=${status}` : ""}`)).requests);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [status, toast]);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);
  return { rows, load };
}

function RequestRow({ r, onDone, compact }: { r: JoinRequest; onDone: () => void; compact?: boolean }) {
  const toast = useStableToast();
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  const act = async (body: Record<string, string>, ok: string) => {
    setBusy(true);
    try {
      await api(`/api/v1/staff/join-requests/${r.id}`, { method: "POST", json: body });
      toast.success(ok);
      onDone();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="py-3 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="font-semibold">
            {r.student?.name ?? "—"} <span className="text-[hsl(var(--muted-foreground))] font-normal">→ {r.group?.name ?? "—"}</span>
          </p>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            {r.student?.phone} · joy: {r.group?.seats} · yubordi: {r.requestedBy} · {ago(r.createdAt)}
            {r.student?.lastPayment && ` · to‘lov: ${som(r.student.lastPayment.amount)}`}
          </p>
          {r.note && <p className="text-sm mt-1">«{r.note}»</p>}
          {r.status === "REJECTED" && r.reason && <p className="text-sm mt-1 text-rose-600">Sabab: {r.reason}</p>}
          {r.decidedBy && r.status !== "PENDING" && (
            <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
              {r.decidedBy} · {ago(r.decidedAt!)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {r.status !== "PENDING" || !compact ? <Pill tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Pill> : null}
          {r.status === "PENDING" && r.canDecide && !rejecting && (
            <>
              <button disabled={busy} onClick={() => act({ action: "approve" }, "O‘quvchi guruhga qo‘shildi")} className={btnPrimary}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Tasdiqlash
              </button>
              <button disabled={busy} onClick={() => setRejecting(true)} className={btnGhost}>
                <X className="w-4 h-4" /> Rad etish
              </button>
            </>
          )}
          {r.status === "PENDING" && !r.canDecide && (
            <button disabled={busy} onClick={() => act({ action: "cancel" }, "So‘rov bekor qilindi")} className={btnGhost}>
              <Undo2 className="w-4 h-4" /> Bekor qilish
            </button>
          )}
        </div>
      </div>
      {rejecting && (
        <div className="flex gap-2">
          <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Sabab: masalan, darajasi mos emas — A1 guruhga" className={inputCls} />
          <button disabled={busy || reason.trim().length < 3} onClick={() => act({ action: "reject", reason }, "So‘rov rad etildi")} className={btnPrimary}>
            Yuborish
          </button>
          <button onClick={() => setRejecting(false)} className={btnGhost}>
            Bekor
          </button>
        </div>
      )}
    </div>
  );
}

/** To‘liq sahifa: holat bo‘yicha filtr. */
export function JoinRequestsPage({ title, description }: { title: string; description: string }) {
  const [status, setStatus] = useState<string>("PENDING");
  const { rows, load } = useRequests(status || undefined);
  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description}>
        <div className="flex flex-wrap gap-1">
          {[
            ["PENDING", "Kutilmoqda"],
            ["APPROVED", "Qo‘shilgan"],
            ["REJECTED", "Rad etilgan"],
            ["", "Hammasi"],
          ].map(([k, v]) => (
            <button
              key={k}
              onClick={() => setStatus(k)}
              className={cn("px-3 h-9 rounded-xl text-sm border", status === k ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] border-transparent" : "border-[hsl(var(--border))]")}
            >
              {v}
            </button>
          ))}
        </div>
      </PageHeader>
      <Panel icon={<UserPlus className="w-4 h-4" />} title="So‘rovlar">
        {!rows ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">So‘rov yo‘q.</p>
        ) : (
          <div className="divide-y divide-[hsl(var(--border))]">
            {rows.map((r) => (
              <RequestRow key={r.id} r={r} onDone={load} />
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

/** Ustoz bosh sahifasi: kutilayotgan so‘rovlar bo‘lsa — ko‘zga tashlanadigan karta. */
export function PendingJoinRequestsCard({ href }: { href: string }) {
  const { rows, load } = useRequests("PENDING");
  if (!rows || rows.length === 0) return null;
  return (
    <div className="p-5 rounded-2xl border-2 border-amber-400/60 bg-amber-50/60 dark:bg-amber-950/20">
      <div className="flex items-center justify-between mb-1">
        <h3 className="flex items-center gap-2 font-semibold">
          <UserPlus className="w-5 h-5 text-amber-600" /> Guruhga qo‘shilish so‘rovlari: {rows.length}
        </h3>
        <Link href={href} className="text-xs text-[hsl(var(--primary))] hover:underline">
          Hammasi
        </Link>
      </div>
      <p className="text-xs text-[hsl(var(--muted-foreground))]">Operator qo‘shgan o‘quvchi siz tasdiqlaganingizdan keyin guruhga qo‘shiladi.</p>
      <div className="divide-y divide-[hsl(var(--border))]">
        {rows.slice(0, 5).map((r) => (
          <RequestRow key={r.id} r={r} onDone={load} compact />
        ))}
      </div>
    </div>
  );
}
