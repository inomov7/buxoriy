"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Loader2,
  Pause,
  Play,
  Plus,
  KeyRound,
  ShieldOff,
  ShieldCheck,
  Save,
  Download,
  Check,
  Receipt,
} from "lucide-react";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { cn } from "@/lib/utils";
import {
  useStableToast,
  api,
  errText,
  ago,
  fmtDate,
  Panel,
  Pill,
  inputCls,
  btnPrimary,
  btnGhost,
} from "@/components/growth/common";
import { som } from "./centers-dashboard";

type PlanId = "START" | "STANDARD" | "PRO" | "PREMIUM";

interface Detail {
  center: {
    id: string;
    name: string;
    code: string;
    phone: string;
    city: string;
    status: "ACTIVE" | "SUSPENDED";
    plan: PlanId;
    maxStudents: number;
    monthlyPrice: number;
    paidUntil: string | null;
    note: string | null;
    createdAt: string;
  };
  admins: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string;
    isActive: boolean;
    lastLoginAt: string | null;
  }[];
  invoices: {
    id: string;
    period: string;
    amount: number;
    status: "UNPAID" | "PAID" | "VOID";
    dueDate: string;
    paidAt: string | null;
  }[];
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

const PLAN_LABELS: Record<PlanId, string> = {
  START: "Start",
  STANDARD: "Standart",
  PRO: "Pro",
  PREMIUM: "Premium",
};

/** Bitta markaz: tarif va to‘lov muddati, faollik, to‘xtatish va Super admin loginlari. */
export function CenterDetail({ id }: { id: string }) {
  const toast = useStableToast();
  const [data, setData] = useState<Detail | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmSuspend, setConfirmSuspend] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api<Detail>(`/api/v1/creator/centers/${id}`);
      setData(d);
      setForm({
        name: d.center.name,
        city: d.center.city,
        phone: d.center.phone,
        plan: d.center.plan,
        maxStudents: String(d.center.maxStudents),
        monthlyPrice: String(d.center.monthlyPrice),
        paidUntil: d.center.paidUntil ? d.center.paidUntil.slice(0, 10) : "",
        note: d.center.note ?? "",
      });
    } catch (e) {
      toast.error(errText(e));
    }
  }, [id, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const patch = async (body: Record<string, unknown>, ok: string) => {
    setSaving(true);
    try {
      await api(`/api/v1/creator/centers/${id}`, {
        method: "PATCH",
        json: body,
      });
      toast.success(ok);
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--muted-foreground))]" />
      </div>
    );
  }
  const { center, stats } = data;
  const suspended = center.status === "SUSPENDED";

  return (
    <div className="space-y-6">
      <Link
        href="/creator"
        className="inline-flex items-center gap-1.5 text-sm text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
      >
        <ArrowLeft className="w-4 h-4" />
        Barcha markazlar
      </Link>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">{center.name}</h1>
            <Pill tone={suspended ? "red" : "green"}>
              {suspended ? "To‘xtatilgan" : "Faol"}
            </Pill>
          </div>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1">
            Kod: <span className="font-mono font-semibold">{center.code}</span>
            {center.city && ` · ${center.city}`} ·{" "}
            {stats.lastActivityAt
              ? `oxirgi kirish ${ago(stats.lastActivityAt)}`
              : "hali kirilmagan"}
          </p>
        </div>
        <div className="flex gap-2">
          <a
            href={`/api/v1/creator/centers/${center.id}/export`}
            className={btnGhost}
          >
            <Download className="w-4 h-4" />
            Excel
          </a>
          <button
            onClick={() =>
              suspended
                ? patch({ status: "ACTIVE" }, "Markaz qayta faollashtirildi")
                : setConfirmSuspend(true)
            }
            disabled={saving}
            className={cn(
              btnGhost,
              suspended ? "text-emerald-600" : "text-red-600",
            )}
          >
            {suspended ? (
              <Play className="w-4 h-4" />
            ) : (
              <Pause className="w-4 h-4" />
            )}
            {suspended ? "Faollashtirish" : "To‘xtatish"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          [
            "O‘quvchilar",
            `${stats.students} / ${center.maxStudents >= 100000 ? "∞" : center.maxStudents}`,
          ],
          ["Ustozlar", stats.teachers],
          ["Operatorlar", stats.operators],
          ["Faol guruhlar", stats.groups],
          ["Shu oy tushum", som(stats.monthRevenue)],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4"
          >
            <div className="text-xs text-[hsl(var(--muted-foreground))]">
              {label}
            </div>
            <div className="text-xl font-bold mt-1">{value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Panel title="Tarif va to‘lov">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              patch(form, "Saqlandi");
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Nomi">
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Shahar">
                <input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Tarif">
                <select
                  value={form.plan}
                  onChange={(e) => setForm({ ...form, plan: e.target.value })}
                  className={inputCls}
                >
                  {(Object.keys(PLAN_LABELS) as PlanId[]).map((p) => (
                    <option key={p} value={p}>
                      {PLAN_LABELS[p]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="O‘quvchilar chegarasi">
                <input
                  type="number"
                  min={1}
                  value={form.maxStudents}
                  onChange={(e) =>
                    setForm({ ...form, maxStudents: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Oylik narx (so‘m)">
                <input
                  type="number"
                  min={0}
                  value={form.monthlyPrice}
                  onChange={(e) =>
                    setForm({ ...form, monthlyPrice: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="To‘langan muddat">
                <input
                  type="date"
                  value={form.paidUntil}
                  onChange={(e) =>
                    setForm({ ...form, paidUntil: e.target.value })
                  }
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="Izoh">
              <textarea
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                rows={2}
                className={cn(inputCls, "h-auto py-2")}
              />
            </Field>
            <div className="flex justify-end">
              <button type="submit" disabled={saving} className={btnPrimary}>
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Saqlash
              </button>
            </div>
          </form>
        </Panel>

        <AdminsPanel
          centerId={center.id}
          admins={data.admins}
          onChanged={load}
          toast={toast}
        />
        <InvoicesPanel
          centerId={center.id}
          invoices={data.invoices}
          onChanged={load}
          toast={toast}
        />
      </div>

      <ConfirmModal
        isOpen={confirmSuspend}
        onClose={() => setConfirmSuspend(false)}
        onConfirm={async () => {
          setConfirmSuspend(false);
          await patch(
            { status: "SUSPENDED" },
            "Markaz to‘xtatildi — uning barcha loginlari vaqtincha ishlamaydi",
          );
        }}
        title="Markazni to‘xtatish"
        description={`“${center.name}” xodimlari va o‘quvchilari CRM va ilovaga kira olmaydi. Ma’lumotlar saqlanadi, istalgan payt qayta yoqish mumkin.`}
        confirmText="To‘xtatish"
        variant="warning"
      />
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-[hsl(var(--muted-foreground))]">
        {label}
      </span>
      {children}
    </label>
  );
}

function AdminsPanel({
  centerId,
  admins,
  onChanged,
  toast,
}: {
  centerId: string;
  admins: Detail["admins"];
  onChanged: () => void;
  toast: ReturnType<typeof useStableToast>;
}) {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    password: "",
  });
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      onChanged();
      return true;
    } catch (e) {
      toast.error(errText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Super adminlar"
      action={
        <button onClick={() => setAdding((v) => !v)} className={btnGhost}>
          <Plus className="w-4 h-4" />
          Qo‘shish
        </button>
      }
    >
      {adding && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(
              () =>
                api(`/api/v1/creator/centers/${centerId}/admins`, {
                  method: "POST",
                  json: form,
                }),
              "Super admin qo‘shildi",
            );
            if (ok) {
              setAdding(false);
              setForm({ firstName: "", lastName: "", phone: "", password: "" });
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4 p-3 rounded-xl bg-[hsl(var(--muted))]/40"
        >
          <input
            value={form.firstName}
            onChange={(e) => setForm({ ...form, firstName: e.target.value })}
            placeholder="Ism"
            className={inputCls}
            required
          />
          <input
            value={form.lastName}
            onChange={(e) => setForm({ ...form, lastName: e.target.value })}
            placeholder="Familiya"
            className={inputCls}
          />
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="Telefon"
            className={inputCls}
            required
          />
          <input
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Parol (6+)"
            className={inputCls}
            autoComplete="new-password"
            required
          />
          <div className="sm:col-span-2 flex justify-end">
            <button type="submit" disabled={busy} className={btnPrimary}>
              Yaratish
            </button>
          </div>
        </form>
      )}
      <ul className="divide-y divide-[hsl(var(--border))]">
        {admins.map((a) => (
          <li key={a.id} className="py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-sm">
                  {a.firstName} {a.lastName}{" "}
                  {!a.isActive && <Pill tone="red">Bloklangan</Pill>}
                </div>
                <div className="text-xs text-[hsl(var(--muted-foreground))]">
                  {a.phone} ·{" "}
                  {a.lastLoginAt
                    ? `kirgan ${ago(a.lastLoginAt)}`
                    : "hali kirmagan"}
                </div>
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setResetFor(resetFor === a.id ? null : a.id)}
                  className={cn(btnGhost, "h-8 px-2.5")}
                  title="Yangi parol"
                >
                  <KeyRound className="w-4 h-4" />
                </button>
                <button
                  onClick={() =>
                    run(
                      () =>
                        api(
                          `/api/v1/creator/centers/${centerId}/admins/${a.id}`,
                          { method: "PATCH", json: { isActive: !a.isActive } },
                        ),
                      a.isActive ? "Bloklandi" : "Blokdan chiqarildi",
                    )
                  }
                  disabled={busy}
                  className={cn(
                    btnGhost,
                    "h-8 px-2.5",
                    a.isActive ? "text-red-600" : "text-emerald-600",
                  )}
                  title={a.isActive ? "Bloklash" : "Blokdan chiqarish"}
                >
                  {a.isActive ? (
                    <ShieldOff className="w-4 h-4" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
            {resetFor === a.id && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await run(
                    () =>
                      api(
                        `/api/v1/creator/centers/${centerId}/admins/${a.id}`,
                        { method: "PATCH", json: { password: newPassword } },
                      ),
                    "Parol yangilandi — eski sessiyalar tugatildi",
                  );
                  if (ok) {
                    setResetFor(null);
                    setNewPassword("");
                  }
                }}
                className="flex gap-2 mt-2"
              >
                <input
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Yangi parol (6+)"
                  className={inputCls}
                  autoComplete="new-password"
                />
                <button
                  type="submit"
                  disabled={busy || newPassword.length < 6}
                  className={btnPrimary}
                >
                  Saqlash
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function InvoicesPanel({
  centerId,
  invoices,
  onChanged,
  toast,
}: {
  centerId: string;
  invoices: Detail["invoices"];
  onChanged: () => void;
  toast: ReturnType<typeof useStableToast>;
}) {
  const now = new Date();
  const [period, setPeriod] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
  );
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      onChanged();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel
      title="Ijara fakturalari"
      icon={<Receipt className="w-4 h-4 text-emerald-500" />}
      className="xl:col-span-2"
    >
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input
          type="month"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className={cn(inputCls, "w-44")}
          aria-label="Davr"
        />
        <button
          onClick={() =>
            run(
              () =>
                api(`/api/v1/creator/centers/${centerId}/invoices`, {
                  method: "POST",
                  json: { period },
                }),
              "Faktura yaratildi",
            )
          }
          disabled={busy || !period}
          className={btnGhost}
        >
          <Plus className="w-4 h-4" />
          Faktura yaratish
        </button>
      </div>
      {invoices.length === 0 ? (
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Fakturalar yo‘q
        </p>
      ) : (
        <ul className="divide-y divide-[hsl(var(--border))]">
          {invoices.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
            >
              <span className="font-semibold w-20">{i.period}</span>
              <span>{som(i.amount)}</span>
              {i.status === "PAID" ? (
                <Pill tone="green">
                  To‘langan {i.paidAt ? fmtDate(i.paidAt) : ""}
                </Pill>
              ) : i.status === "VOID" ? (
                <Pill>Bekor</Pill>
              ) : (
                <Pill tone={new Date(i.dueDate) < new Date() ? "red" : "amber"}>
                  {fmtDate(i.dueDate)} gacha
                </Pill>
              )}
              <div className="flex gap-1.5">
                {i.status === "UNPAID" && (
                  <button
                    onClick={() =>
                      run(
                        () =>
                          api(`/api/v1/creator/invoices/${i.id}`, {
                            method: "PATCH",
                            json: { action: "pay" },
                          }),
                        "To‘landi — muddat uzaytirildi",
                      )
                    }
                    disabled={busy}
                    className={cn(btnPrimary, "h-8 px-2.5")}
                  >
                    <Check className="w-4 h-4" />
                    To‘landi
                  </button>
                )}
                <a
                  href={`/api/v1/creator/invoices/${i.id}/pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(btnGhost, "h-8 px-2.5")}
                  aria-label="PDF"
                >
                  <Download className="w-4 h-4" />
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
