"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Gift, Ticket, Plus, Loader2, Check, X, Phone } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, Panel, Pill, inputCls, btnPrimary, btnGhost } from "./common";

interface Referral {
  id: string;
  name: string;
  phone: string;
  status: "PENDING" | "ENROLLED" | "REWARDED" | "REJECTED";
  isStudentNow: boolean;
  referrerId: string;
  referrerName: string;
  referrerPhone: string;
  code: string | null;
  rewardDays: number | null;
  createdAt: string;
}

interface PromoCode {
  id: string;
  code: string;
  description: string | null;
  discountPercent: number | null;
  bonusDays: number | null;
  maxUses: number | null;
  usedCount: number;
  validUntil: string | null;
  active: boolean;
}

interface Redemption {
  id: string;
  code: string;
  discountPercent: number | null;
  bonusDays: number | null;
  studentId: string;
  studentName: string;
  phone: string;
  status: "PENDING" | "APPLIED";
  createdAt: string;
}

const REF_STATUS = {
  PENDING: { label: "Kutilmoqda", tone: "amber" },
  ENROLLED: { label: "O'qishga kirdi", tone: "sky" },
  REWARDED: { label: "Mukofotlandi", tone: "green" },
  REJECTED: { label: "Rad etildi", tone: "red" },
} as const;

/**
 * "Do'stni taklif qilish" va promokodlar.
 * Direktor promokod yaratadi; operator taklif va promokodlarni qo'llaydi.
 */
export function PromoReferrals({ studentHref, canCreate }: { studentHref: string; canCreate: boolean }) {
  const toast = useStableToast();
  const [tab, setTab] = useState<"referrals" | "promo">("referrals");
  const [referrals, setReferrals] = useState<Referral[] | null>(null);
  const [promo, setPromo] = useState<{ codes: PromoCode[]; redemptions: Redemption[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, p] = await Promise.all([
        api<Referral[]>("/api/v1/staff/referrals"),
        api<{ codes: PromoCode[]; redemptions: Redemption[] }>("/api/v1/staff/promo"),
      ]);
      setReferrals(r);
      setPromo(p);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  const pendingRefs = referrals?.filter((r) => r.status === "PENDING" || r.status === "ENROLLED").length ?? 0;
  const pendingPromo = promo?.redemptions.filter((r) => r.status === "PENDING").length ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Takliflar va promokodlar" description="O'quvchilar do'stlarini taklif qiladi va promokod kiritadi — mukofotlar shu yerda beriladi" />

      <div className="flex gap-1.5">
        {[
          { id: "referrals" as const, label: "Do'st takliflari", icon: Gift, count: pendingRefs },
          { id: "promo" as const, label: "Promokodlar", icon: Ticket, count: pendingPromo },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-sm font-semibold cursor-pointer",
              tab === t.id
                ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]"
                : "text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"
            )}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
            {t.count > 0 && <span className="px-1.5 rounded-full bg-red-500 text-white text-[11px]">{t.count}</span>}
          </button>
        ))}
      </div>

      {tab === "referrals" && (
        <Panel>
          {!referrals ? (
            <Spinner />
          ) : referrals.length === 0 ? (
            <EmptyState
              icon={<Gift className="w-8 h-8 text-[hsl(var(--muted-foreground))]" />}
              title="Takliflar yo'q"
              description="O'quvchi ilovada do'stini taklif qilsa, u lead sifatida tushadi va shu yerda ko'rinadi."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs uppercase text-[hsl(var(--muted-foreground))] text-left">
                  <tr>
                    <th className="px-3 py-3 font-semibold">Taklif qilingan</th>
                    <th className="px-3 py-3 font-semibold">Kim taklif qildi</th>
                    <th className="px-3 py-3 font-semibold">Holat</th>
                    <th className="px-3 py-3 font-semibold text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[hsl(var(--border))]">
                  {referrals.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-[hsl(var(--foreground))]">{r.name}</div>
                        <a href={`tel:${r.phone}`} className="text-xs text-[hsl(var(--muted-foreground))] inline-flex items-center gap-1 hover:underline">
                          <Phone className="w-3 h-3" />
                          {r.phone}
                        </a>
                        <div className="text-xs text-[hsl(var(--muted-foreground))]">{fmtDate(r.createdAt)}</div>
                      </td>
                      <td className="px-3 py-3">
                        <Link href={`${studentHref}/${r.referrerId}`} className="font-medium text-[hsl(var(--foreground))] hover:underline">
                          {r.referrerName}
                        </Link>
                        {r.code && <div className="text-xs font-mono text-[hsl(var(--muted-foreground))]">{r.code}</div>}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1 items-start">
                          <Pill tone={REF_STATUS[r.status].tone}>
                            {REF_STATUS[r.status].label}
                            {r.rewardDays ? ` · +${r.rewardDays} kun` : ""}
                          </Pill>
                          {r.isStudentNow && r.status !== "REWARDED" && <Pill tone="green">O&apos;quvchi bo&apos;ldi</Pill>}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right">
                        {(r.status === "PENDING" || r.status === "ENROLLED") && (
                          <div className="inline-flex gap-1.5">
                            <button
                              onClick={() =>
                                act(
                                  r.id,
                                  () => api(`/api/v1/staff/referrals/${r.id}`, { method: "PATCH", json: { action: "reward", days: 7 } }),
                                  `${r.referrerName}ga 7 kun va 100 ball berildi`
                                )
                              }
                              disabled={busy === r.id}
                              className={btnPrimary}
                              title="Taklif qilgan o'quvchining abonementi 7 kunga uzayadi va 100 ball beriladi"
                            >
                              {busy === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gift className="w-4 h-4" />}
                              Mukofot
                            </button>
                            <button
                              onClick={() =>
                                act(r.id, () => api(`/api/v1/staff/referrals/${r.id}`, { method: "PATCH", json: { action: "reject" } }), "Rad etildi")
                              }
                              disabled={busy === r.id}
                              className={btnGhost}
                              aria-label="Rad etish"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === "promo" && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-6">
            <Panel title="Kiritilgan promokodlar" icon={<Ticket className="w-4 h-4 text-violet-500" />}>
              {!promo ? (
                <Spinner />
              ) : promo.redemptions.length === 0 ? (
                <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali hech kim promokod kiritmagan.</p>
              ) : (
                <ul className="divide-y divide-[hsl(var(--border))]">
                  {promo.redemptions.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <Link href={`${studentHref}/${r.studentId}`} className="font-semibold text-[hsl(var(--foreground))] hover:underline">
                          {r.studentName}
                        </Link>
                        <div className="text-xs text-[hsl(var(--muted-foreground))]">
                          <span className="font-mono font-semibold">{r.code}</span>
                          {r.discountPercent ? ` · -${r.discountPercent}% chegirma` : ""}
                          {r.bonusDays ? ` · +${r.bonusDays} kun` : ""} · {fmtDate(r.createdAt)}
                        </div>
                      </div>
                      {r.status === "APPLIED" ? (
                        <Pill tone="green">Qo&apos;llangan</Pill>
                      ) : (
                        <button
                          onClick={() =>
                            act(
                              r.id,
                              () => api(`/api/v1/staff/promo/redemptions/${r.id}`, { method: "PATCH" }),
                              r.bonusDays ? `Qo'llandi: abonement +${r.bonusDays} kun` : "Qo'llandi"
                            )
                          }
                          disabled={busy === r.id}
                          className={btnPrimary}
                          title="To'lovda chegirma berilgach belgilang; bonus kunlar abonementga qo'shiladi"
                        >
                          {busy === r.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                          Qo&apos;llandi
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Promokodlar">
              {!promo ? (
                <Spinner />
              ) : promo.codes.length === 0 ? (
                <p className="text-sm text-[hsl(var(--muted-foreground))]">Promokod yaratilmagan.</p>
              ) : (
                <ul className="divide-y divide-[hsl(var(--border))]">
                  {promo.codes.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <div className="font-mono font-bold text-[hsl(var(--foreground))]">{c.code}</div>
                        <div className="text-xs text-[hsl(var(--muted-foreground))]">
                          {[
                            c.discountPercent && `-${c.discountPercent}%`,
                            c.bonusDays && `+${c.bonusDays} kun`,
                            `${c.usedCount}${c.maxUses ? `/${c.maxUses}` : ""} marta ishlatilgan`,
                            c.validUntil && `${fmtDate(c.validUntil)} gacha`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                        {c.description && <div className="text-xs text-[hsl(var(--muted-foreground))]">{c.description}</div>}
                      </div>
                      {canCreate ? (
                        <button
                          onClick={() =>
                            act(
                              c.id,
                              () => api(`/api/v1/staff/promo/${c.id}`, { method: "PATCH", json: { active: !c.active } }),
                              c.active ? "O'chirildi" : "Yoqildi"
                            )
                          }
                          disabled={busy === c.id}
                          className={cn(btnGhost, c.active ? "text-emerald-600" : "text-[hsl(var(--muted-foreground))]")}
                        >
                          {c.active ? "Faol" : "O'chirilgan"}
                        </button>
                      ) : (
                        <Pill tone={c.active ? "green" : "muted"}>{c.active ? "Faol" : "O'chirilgan"}</Pill>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
          {canCreate && <NewPromoForm onCreated={load} toast={toast} />}
        </div>
      )}
    </div>
  );
}

function Spinner() {
  return (
    <div className="flex justify-center py-10">
      <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--muted-foreground))]" />
    </div>
  );
}

function NewPromoForm({ onCreated, toast }: { onCreated: () => void; toast: ReturnType<typeof useStableToast> }) {
  const [form, setForm] = useState({ code: "", description: "", discountPercent: "", bonusDays: "", maxUses: "", validUntil: "" });
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/v1/staff/promo", { method: "POST", json: form });
      toast.success(`${form.code.toUpperCase()} yaratildi`);
      setForm({ code: "", description: "", discountPercent: "", bonusDays: "", maxUses: "", validUntil: "" });
      onCreated();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Yangi promokod" icon={<Plus className="w-4 h-4 text-violet-500" />} className="h-fit">
      <form onSubmit={submit} className="space-y-2.5">
        <input
          value={form.code}
          onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          placeholder="KOD, masalan BAHOR20"
          className={cn(inputCls, "font-mono")}
          required
        />
        <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Izoh" className={inputCls} />
        <div className="flex gap-2">
          <input
            type="number"
            min={1}
            max={100}
            value={form.discountPercent}
            onChange={(e) => setForm({ ...form, discountPercent: e.target.value })}
            placeholder="Chegirma %"
            className={inputCls}
          />
          <input
            type="number"
            min={1}
            max={365}
            value={form.bonusDays}
            onChange={(e) => setForm({ ...form, bonusDays: e.target.value })}
            placeholder="Bonus kun"
            className={inputCls}
          />
        </div>
        <div className="flex gap-2">
          <input
            type="number"
            min={1}
            value={form.maxUses}
            onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
            placeholder="Limit (ixtiyoriy)"
            className={inputCls}
          />
          <input
            type="date"
            value={form.validUntil}
            onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
            className={inputCls}
            aria-label="Amal qilish muddati"
          />
        </div>
        <button type="submit" disabled={busy || !form.code} className={cn(btnPrimary, "w-full")}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Yaratish
        </button>
      </form>
    </Panel>
  );
}
