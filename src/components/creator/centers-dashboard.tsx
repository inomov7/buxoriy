"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Users, Wallet, AlertTriangle, Plus, Loader2, X, ChevronRight, Search } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, ago, Pill, inputCls, btnPrimary, btnGhost } from "@/components/growth/common";

type PlanId = "START" | "STANDARD" | "PRO" | "PREMIUM";

interface CenterRow {
  id: string;
  name: string;
  code: string;
  phone: string;
  city: string;
  status: "ACTIVE" | "SUSPENDED";
  isTrial?: boolean;
  plan: PlanId;
  maxStudents: number;
  monthlyPrice: number;
  paidUntil: string | null;
  createdAt: string;
  stats: {
    students: number;
    teachers: number;
    operators: number;
    groups: number;
    monthRevenue: number;
    lastActivityAt: string | null;
    monthLeads: number;
  };
}

interface Data {
  centers: CenterRow[];
  totals: { centers: number; activeCenters: number; students: number; mrr: number; overdue: number };
  plans: Record<PlanId, { label: string; maxStudents: number; monthlyPrice: number }>;
}

export const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;

/** Creator paneli: platformadagi barcha o‘quv markazlari, ijara tushumi va yangi markaz qo‘shish. */
export function CentersDashboard() {
  const toast = useStableToast();
  const [data, setData] = useState<Data | null>(null);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api<Data>("/api/v1/creator/centers"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = (data?.centers ?? []).filter((c) =>
    `${c.name} ${c.code} ${c.city}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader title="O‘quv markazlari" description="Platformaga ulangan markazlar, tariflar va ijara tushumi">
        <button onClick={() => setCreating(true)} className={btnPrimary}>
          <Plus className="w-4 h-4" />
          Yangi markaz
        </button>
      </PageHeader>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard title="Faol markazlar" value={data ? `${data.totals.activeCenters} / ${data.totals.centers}` : "—"} icon={Building2} />
        <StatCard title="Jami o‘quvchilar" value={data ? data.totals.students : "—"} icon={Users} iconColor="text-sky-600" iconBg="bg-sky-100 dark:bg-sky-950/40" />
        <StatCard title="Oylik ijara tushumi (MRR)" value={data ? som(data.totals.mrr) : "—"} icon={Wallet} iconColor="text-emerald-600" iconBg="bg-emerald-100 dark:bg-emerald-950/40" />
        <StatCard title="To‘lov muddati o‘tgan" value={data ? data.totals.overdue : "—"} icon={AlertTriangle} iconColor="text-amber-600" iconBg="bg-amber-100 dark:bg-amber-950/40" />
      </div>

      <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden">
        <div className="p-3 border-b border-[hsl(var(--border))]">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nomi, kodi yoki shahri" className={cn(inputCls, "pl-9")} />
          </div>
        </div>
        {!data ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--muted-foreground))]" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs uppercase text-[hsl(var(--muted-foreground))] bg-[hsl(var(--muted))]/50 text-left">
                <tr>
                  <th className="px-5 py-3 font-semibold">Markaz</th>
                  <th className="px-5 py-3 font-semibold">Tarif</th>
                  <th className="px-5 py-3 font-semibold">O‘quvchilar</th>
                  <th className="px-5 py-3 font-semibold">Jamoa</th>
                  <th className="px-5 py-3 font-semibold">To‘langan</th>
                  <th className="px-5 py-3 font-semibold">Faollik</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {rows.map((c) => {
                  const usage = c.maxStudents ? c.stats.students / c.maxStudents : 0;
                  const overdue = c.paidUntil && new Date(c.paidUntil) < new Date();
                  return (
                    <tr key={c.id} className="hover:bg-[hsl(var(--muted))]/30">
                      <td className="px-5 py-3.5">
                        <Link href={`/creator/centers/${c.id}`} className="font-semibold text-[hsl(var(--foreground))] hover:underline">
                          {c.name}
                        </Link>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="font-mono text-xs text-[hsl(var(--muted-foreground))]">{c.code}</span>
                          {c.city && <span className="text-xs text-[hsl(var(--muted-foreground))]">· {c.city}</span>}
                          {c.status === "SUSPENDED" && <Pill tone="red">To‘xtatilgan</Pill>}
                          {c.isTrial && <Pill tone="amber">Sinov</Pill>}
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <Pill tone="violet">{data.plans[c.plan]?.label ?? c.plan}</Pill>
                        <div className="text-xs text-[hsl(var(--muted-foreground))] mt-1">{som(c.monthlyPrice)}/oy</div>
                      </td>
                      <td className="px-5 py-3.5 w-48">
                        <div className="font-semibold">
                          {c.stats.students} <span className="text-[hsl(var(--muted-foreground))] font-normal">/ {c.maxStudents >= 100000 ? "∞" : c.maxStudents}</span>
                        </div>
                        <div className="h-1.5 mt-1.5 rounded-full bg-[hsl(var(--muted))] overflow-hidden">
                          <div
                            className={cn("h-full rounded-full", usage >= 0.9 ? "bg-amber-500" : "bg-violet-500")}
                            style={{ width: `${Math.min(100, usage * 100)}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--muted-foreground))]">
                        {c.stats.teachers} ustoz · {c.stats.operators} operator
                        <div>{c.stats.groups} faol guruh</div>
                      </td>
                      <td className="px-5 py-3.5">
                        {c.paidUntil ? (
                          <Pill tone={overdue ? "red" : "green"}>{fmtDate(c.paidUntil)} gacha</Pill>
                        ) : (
                          <span className="text-xs text-[hsl(var(--muted-foreground))]">Belgilanmagan</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[hsl(var(--muted-foreground))]">
                        {c.stats.lastActivityAt ? ago(c.stats.lastActivityAt) : "Hali kirilmagan"}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link href={`/creator/centers/${c.id}`} className={cn(btnGhost, "h-8 px-2.5")} aria-label="Batafsil">
                          <ChevronRight className="w-4 h-4" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-[hsl(var(--muted-foreground))]">
                      Markaz topilmadi
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {creating && data && <NewCenterModal plans={data.plans} onClose={() => setCreating(false)} onCreated={load} toast={toast} />}
    </div>
  );
}

function NewCenterModal({
  plans,
  onClose,
  onCreated,
  toast,
}: {
  plans: Data["plans"];
  onClose: () => void;
  onCreated: () => void;
  toast: ReturnType<typeof useStableToast>;
}) {
  const [form, setForm] = useState({
    name: "",
    code: "",
    city: "",
    phone: "",
    plan: "START" as PlanId,
    maxStudents: String(plans.START.maxStudents),
    monthlyPrice: String(plans.START.monthlyPrice),
    paidUntil: "",
    adminFirstName: "",
    adminLastName: "",
    adminPhone: "",
    adminPassword: "",
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const pickPlan = (plan: PlanId) =>
    setForm((f) => ({ ...f, plan, maxStudents: String(plans[plan].maxStudents), monthlyPrice: String(plans[plan].monthlyPrice) }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api("/api/v1/creator/centers", {
        method: "POST",
        json: {
          name: form.name,
          code: form.code,
          city: form.city,
          phone: form.phone,
          plan: form.plan,
          maxStudents: form.maxStudents,
          monthlyPrice: form.monthlyPrice,
          paidUntil: form.paidUntil,
          admin: { firstName: form.adminFirstName, lastName: form.adminLastName, phone: form.adminPhone, password: form.adminPassword },
        },
      });
      toast.success(`“${form.name}” qo‘shildi — Super admin endi CRM’ga kira oladi`);
      onCreated();
      onClose();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Yangi o‘quv markazi</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] cursor-pointer" aria-label="Yopish">
            <X className="w-5 h-5" />
          </button>
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold mb-2">Markaz</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Nomi: Smart English" className={inputCls} required />
            <input
              value={form.code}
              onChange={(e) => set("code", e.target.value.toUpperCase())}
              placeholder="Kod: SMART (ilovada tanlash uchun)"
              className={cn(inputCls, "font-mono")}
              required
            />
            <input value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Shahar" className={inputCls} />
            <input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="Markaz telefoni" className={inputCls} />
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold mb-2">Tarif</legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(plans) as PlanId[]).map((p) => (
              <button
                type="button"
                key={p}
                onClick={() => pickPlan(p)}
                className={cn(
                  "rounded-xl border p-3 text-left cursor-pointer",
                  form.plan === p ? "border-violet-500 bg-violet-50 dark:bg-violet-950/30" : "border-[hsl(var(--border))]"
                )}
              >
                <div className="font-semibold text-sm">{plans[p].label}</div>
                <div className="text-xs text-[hsl(var(--muted-foreground))]">{som(plans[p].monthlyPrice)}</div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="text-xs text-[hsl(var(--muted-foreground))] space-y-1">
              <span>O‘quvchilar chegarasi</span>
              <input type="number" min={1} value={form.maxStudents} onChange={(e) => set("maxStudents", e.target.value)} className={inputCls} />
            </label>
            <label className="text-xs text-[hsl(var(--muted-foreground))] space-y-1">
              <span>Oylik narx (so‘m)</span>
              <input type="number" min={0} value={form.monthlyPrice} onChange={(e) => set("monthlyPrice", e.target.value)} className={inputCls} />
            </label>
            <label className="text-xs text-[hsl(var(--muted-foreground))] space-y-1">
              <span>To‘langan muddat</span>
              <input type="date" value={form.paidUntil} onChange={(e) => set("paidUntil", e.target.value)} className={inputCls} />
            </label>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold mb-2">Super admin (markaz rahbari) logini</legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input value={form.adminFirstName} onChange={(e) => set("adminFirstName", e.target.value)} placeholder="Ism" className={inputCls} required />
            <input value={form.adminLastName} onChange={(e) => set("adminLastName", e.target.value)} placeholder="Familiya" className={inputCls} />
            <input value={form.adminPhone} onChange={(e) => set("adminPhone", e.target.value)} placeholder="Telefon: 90 123 45 67" className={inputCls} required />
            <input
              type="text"
              value={form.adminPassword}
              onChange={(e) => set("adminPassword", e.target.value)}
              placeholder="Vaqtinchalik parol (kamida 6 belgi)"
              className={inputCls}
              autoComplete="new-password"
              required
            />
          </div>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            Super admin shu raqam va parol bilan CRM’ga kiradi, so‘ng o‘zi ustoz, operator va o‘quvchilarga login yaratadi.
          </p>
        </fieldset>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btnGhost}>
            Bekor qilish
          </button>
          <button type="submit" disabled={saving} className={btnPrimary}>
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Markazni yaratish
          </button>
        </div>
      </form>
    </div>
  );
}
