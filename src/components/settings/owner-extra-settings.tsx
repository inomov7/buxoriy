"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Palette, Upload, Trash2, Loader2, Receipt, Download, ShieldCheck, Send, BellRing, FileSpreadsheet } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, Panel, Pill, Progress, btnPrimary, btnGhost, inputCls } from "@/components/growth/common";

const PRESETS = ["#5B3BDB", "#2563EB", "#0E9F6E", "#E11D48", "#EA580C", "#0F766E", "#7C3AED", "#111827"];
const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;

/** Super admin sozlamalari: brend, tarif va fakturalar, xavfsizlik, eslatmalar, eksport. */
export function OwnerExtraSettings() {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mt-6">
      <BrandingCard />
      <BillingCard />
      <SecurityCard />
      <RemindersCard />
      <ExportCard />
    </div>
  );
}

function BrandingCard() {
  const toast = useStableToast();
  const [brand, setBrand] = useState<{ name: string; logoUrl: string | null; brandColor: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<typeof brand>("/api/v1/owner/branding").then(setBrand).catch((e) => toast.error(errText(e)));
  }, [toast]);

  const save = async (body: FormData | Record<string, unknown>) => {
    setBusy(true);
    try {
      const next =
        body instanceof FormData
          ? await api<NonNullable<typeof brand>>("/api/v1/owner/branding", { method: "POST", body })
          : await api<NonNullable<typeof brand>>("/api/v1/owner/branding", { method: "POST", json: body });
      setBrand(next);
      toast.success("Brend saqlandi — sahifa yangilanganda ko‘rinadi");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Markaz brendi" icon={<Palette className="w-4 h-4 text-violet-500" />}>
      <p className="text-sm text-[hsl(var(--muted-foreground))] mb-4">
        Logotip va rang CRM’da hamda o‘quvchilar ilovasida ko‘rinadi.
      </p>
      <div className="flex items-center gap-4">
        <div className="w-20 h-20 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--muted))] overflow-hidden flex items-center justify-center">
          {brand?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.logoUrl} alt="Logotip" className="w-full h-full object-cover" />
          ) : (
            <span className="text-xs text-[hsl(var(--muted-foreground))]">Logo yo‘q</span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const form = new FormData();
              form.set("logo", f);
              save(form);
              e.target.value = "";
            }}
          />
          <button onClick={() => fileRef.current?.click()} disabled={busy} className={btnGhost}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Logotip yuklash
          </button>
          {brand?.logoUrl && (
            <button onClick={() => save({ removeLogo: true })} disabled={busy} className={cn(btnGhost, "text-red-600")}>
              <Trash2 className="w-4 h-4" />
              Olib tashlash
            </button>
          )}
        </div>
      </div>
      <div className="mt-5">
        <p className="text-xs font-semibold mb-2">Asosiy rang</p>
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((c) => (
            <button
              key={c}
              onClick={() => save({ brandColor: c })}
              disabled={busy}
              className={cn(
                "w-9 h-9 rounded-full border-2 cursor-pointer",
                brand?.brandColor === c ? "border-[hsl(var(--foreground))] scale-110" : "border-transparent"
              )}
              style={{ background: c }}
              aria-label={`Rang ${c}`}
            />
          ))}
          <input
            type="color"
            value={brand?.brandColor ?? "#5B3BDB"}
            onChange={(e) => save({ brandColor: e.target.value })}
            className="w-9 h-9 rounded-full cursor-pointer bg-transparent"
            aria-label="Boshqa rang"
          />
          {brand?.brandColor && (
            <button onClick={() => save({ brandColor: null })} disabled={busy} className={cn(btnGhost, "h-8")}>
              Standart
            </button>
          )}
        </div>
      </div>
    </Panel>
  );
}

interface Billing {
  planLabel: string;
  monthlyPrice: number;
  maxStudents: number;
  students: number;
  paidUntil: string | null;
  invoices: { id: string; period: string; amount: number; status: string; dueDate: string; paidAt: string | null }[];
}

function BillingCard() {
  const toast = useStableToast();
  const [b, setB] = useState<Billing | null>(null);
  useEffect(() => {
    api<Billing>("/api/v1/owner/billing").then(setB).catch((e) => toast.error(errText(e)));
  }, [toast]);
  if (!b) return <Panel title="Tarif va to‘lovlar" icon={<Receipt className="w-4 h-4 text-emerald-500" />}><Loader2 className="w-5 h-5 animate-spin" /></Panel>;
  const overdue = b.paidUntil && new Date(b.paidUntil) < new Date();
  return (
    <Panel title="Tarif va to‘lovlar" icon={<Receipt className="w-4 h-4 text-emerald-500" />}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="text-xl font-bold">{b.planLabel}</span>
          <span className="text-sm text-[hsl(var(--muted-foreground))]"> · {som(b.monthlyPrice)}/oy</span>
        </div>
        {b.paidUntil ? (
          <Pill tone={overdue ? "red" : "green"}>{fmtDate(b.paidUntil)} gacha to‘langan</Pill>
        ) : (
          <Pill>To‘lov muddati belgilanmagan</Pill>
        )}
      </div>
      <div className="mt-4">
        <div className="flex justify-between text-xs text-[hsl(var(--muted-foreground))] mb-1">
          <span>O‘quvchilar</span>
          <span>
            {b.students} / {b.maxStudents >= 100000 ? "∞" : b.maxStudents}
          </span>
        </div>
        <Progress value={b.maxStudents ? b.students / b.maxStudents : 0} />
      </div>
      <ul className="mt-4 divide-y divide-[hsl(var(--border))]">
        {b.invoices.length === 0 && <li className="py-2 text-sm text-[hsl(var(--muted-foreground))]">Hisob-fakturalar yo‘q</li>}
        {b.invoices.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span className="font-medium">{i.period}</span>
            <span>{som(i.amount)}</span>
            <Pill tone={i.status === "PAID" ? "green" : new Date(i.dueDate) < new Date() ? "red" : "amber"}>
              {i.status === "PAID" ? "To‘langan" : new Date(i.dueDate) < new Date() ? "Muddati o‘tgan" : "Kutilmoqda"}
            </Pill>
            <a href={`/api/v1/owner/billing/${i.id}/pdf`} target="_blank" rel="noreferrer" className={cn(btnGhost, "h-8 px-2.5")} aria-label="PDF">
              <Download className="w-4 h-4" />
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function SecurityCard() {
  const toast = useStableToast();
  const [state, setState] = useState<{ enabled: boolean; channel: string | null; telegramConfigured: boolean; telegramLinked: boolean } | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await api("/api/v1/auth/two-factor"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const linkTelegram = async () => {
    try {
      const { url } = await api<{ url: string }>("/api/v1/telegram/link", { method: "POST" });
      window.open(url, "_blank", "noopener");
      toast.info("Botda «Start» tugmasini bosing, so‘ng bu sahifani yangilang");
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const toggle = async () => {
    if (!state) return;
    setBusy(true);
    try {
      await api("/api/v1/auth/two-factor", { method: "POST", json: { enable: !state.enabled, password } });
      setPassword("");
      toast.success(state.enabled ? "Ikki bosqichli kirish o‘chirildi" : "Ikki bosqichli kirish yoqildi");
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Xavfsizlik" icon={<ShieldCheck className="w-4 h-4 text-sky-500" />}>
      {!state ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-sm">Telegram</p>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                {state.telegramLinked ? "Ulangan — kodlar va eslatmalar botga keladi" : "Kirish kodlari va eslatmalar uchun"}
              </p>
            </div>
            {state.telegramConfigured ? (
              state.telegramLinked ? (
                <Pill tone="green">Ulangan</Pill>
              ) : (
                <button onClick={linkTelegram} className={btnGhost}>
                  <Send className="w-4 h-4" />
                  Ulash
                </button>
              )
            ) : (
              <Pill>Bot sozlanmagan</Pill>
            )}
          </div>
          <div className="pt-4 border-t border-[hsl(var(--border))]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-sm">Ikki bosqichli kirish</p>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  Paroldan keyin {state.channel === "telegram" ? "Telegram’ga" : "SMS orqali"} kelgan kod so‘raladi
                </p>
              </div>
              <Pill tone={state.enabled ? "green" : "muted"}>{state.enabled ? "Yoqilgan" : "O‘chiq"}</Pill>
            </div>
            <div className="flex gap-2 mt-3">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Joriy parolingiz"
                className={inputCls}
                autoComplete="current-password"
              />
              <button onClick={toggle} disabled={busy || !password} className={btnPrimary}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {state.enabled ? "O‘chirish" : "Yoqish"}
              </button>
            </div>
            {!state.enabled && !state.channel && (
              <p className="text-xs text-amber-600 mt-2">Yoqish uchun avval Telegram’ni ulang (yoki SMS xizmati sozlansin).</p>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

type Toggles = { smsReminders: boolean; telegramReminders: boolean; debtReminders: boolean; parentMonthlyReport: boolean };

function RemindersCard() {
  const toast = useStableToast();
  const [t, setT] = useState<Toggles | null>(null);
  useEffect(() => {
    api<Toggles>("/api/v1/owner/settings").then(setT).catch((e) => toast.error(errText(e)));
  }, [toast]);
  const flip = async (key: keyof Toggles) => {
    if (!t) return;
    const next = { ...t, [key]: !t[key] };
    setT(next);
    try {
      await api("/api/v1/owner/settings", { method: "PUT", json: { [key]: next[key] } });
    } catch (e) {
      setT(t);
      toast.error(errText(e));
    }
  };
  const rows: [keyof Toggles, string, string][] = [
    ["telegramReminders", "Telegram eslatmalari", "Dars boshlanishi, qarzdorlik va hisobotlar Telegram botga"],
    ["smsReminders", "SMS eslatmalari", "Qarzdorlik va oylik hisobot SMS orqali (SMS pullik)"],
    ["debtReminders", "Qarzdorlik eslatmasi", "Abonement tugashidan 3 va 1 kun oldin"],
    ["parentMonthlyReport", "Ota-onaga oylik hisobot", "Har oyning 1-sanasida davomat va baholar"],
  ];
  return (
    <Panel title="Avtomatik eslatmalar" icon={<BellRing className="w-4 h-4 text-amber-500" />}>
      {!t ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <ul className="space-y-3">
          {rows.map(([key, title, hint]) => (
            <li key={key} className="flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-sm">{title}</p>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">{hint}</p>
              </div>
              <button
                role="switch"
                aria-checked={t[key]}
                aria-label={title}
                onClick={() => flip(key)}
                className={cn("w-11 h-6 rounded-full relative transition-colors cursor-pointer shrink-0", t[key] ? "bg-[hsl(var(--primary))]" : "bg-[hsl(var(--muted))]")}
              >
                <span className={cn("absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all", t[key] ? "left-[22px]" : "left-0.5")} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ExportCard() {
  return (
    <Panel title="Ma’lumotlarni yuklab olish" icon={<FileSpreadsheet className="w-4 h-4 text-emerald-500" />}>
      <p className="text-sm text-[hsl(var(--muted-foreground))] mb-4">
        O‘quvchilar, xodimlar, guruhlar, to‘lovlar, davomat, baholar va leadlar — bitta Excel faylda. Platforma har kuni
        bazaning avtomatik zaxira nusxasini ham oladi.
      </p>
      <a href="/api/v1/owner/export" className={btnPrimary}>
        <Download className="w-4 h-4" />
        Excel’ga eksport
      </a>
    </Panel>
  );
}
