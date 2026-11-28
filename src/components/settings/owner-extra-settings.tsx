"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Palette, Upload, Trash2, Loader2, Receipt, Download, ShieldCheck, Send, BellRing, FileSpreadsheet, PhoneCall, Copy, Unplug, Percent } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, fmtDate, Panel, Pill, Progress, btnPrimary, btnGhost, inputCls } from "@/components/growth/common";
import { ApiKeysCard } from "@/components/integrations/api-keys-card";
import { LeadRulesCard } from "@/components/integrations/lead-rules-card";

const PRESETS = ["#5B3BDB", "#2563EB", "#0E9F6E", "#E11D48", "#EA580C", "#0F766E", "#7C3AED", "#111827"];
const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;

/** Super admin sozlamalari: brend, tarif va fakturalar, xavfsizlik, eslatmalar, eksport. */
export function OwnerExtraSettings() {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 mt-6">
      {/* Instagram/Facebook lidlari: havolalar, Meta ID/kalitlar, lidlarni qabul qilish qoidalari */}
      <div className="xl:col-span-2">
        <ApiKeysCard />
      </div>
      <div className="xl:col-span-2">
        <LeadRulesCard />
      </div>
      <BrandingCard />
      <BillingCard />
      <SecurityCard />
      <RemindersCard />
      <DiscountsCard />
      <ContractCard />
      <ExportCard />
      <TelephonyCard />
    </div>
  );
}

function BrandingCard() {
  const toast = useStableToast();
  const [brand, setBrand] = useState<{ name: string; code?: string; logoUrl: string | null; brandColor: string | null } | null>(null);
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
      {brand?.code && (
        <p className="text-sm mb-4">
          Markazingizning ochiq sahifasi (kurslar, narxlar, onlayn yozilish):{" "}
          <a href={`/c/${brand.code}`} target="_blank" rel="noreferrer" className="text-[hsl(var(--primary))] font-medium hover:underline">
            /c/{brand.code}
          </a>
        </p>
      )}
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
      <PlanChanger />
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

interface TelephonyState {
  connected: boolean;
  domain: string | null;
  apiKey: string | null;
  webhookUrl: string | null;
  lastSyncAt: string | null;
  defaultTrunk: string | null;
  wssUrl: string | null;
  staff: { id: string; name: string; role: string; extension: string | null }[];
  extensions?: { num: string; name: string }[];
}

/** IP-telefoniya (OnlinePBX): ulash, webhook manzili va xodimlarga ichki raqam biriktirish. */
function TelephonyCard() {
  const toast = useStableToast();
  const [state, setState] = useState<TelephonyState | null>(null);
  const [extensions, setExtensions] = useState<{ num: string; name: string }[]>([]);
  const [trunks, setTrunks] = useState<{ number: string; phone: string; description: string; online: boolean }[]>([]);
  const [wss, setWss] = useState("");
  const [domain, setDomain] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await api<TelephonyState>("/api/v1/owner/telephony");
      setState(s);
      setDomain(s.domain ?? "");
      setWss(s.wssUrl ?? "");
      if (s.connected) {
        api<{ extensions: { num: string; name: string }[]; trunks: typeof trunks }>("/api/v1/owner/telephony/extensions")
          .then((r) => {
            setExtensions(r.extensions);
            setTrunks(r.trunks ?? []);
          })
          .catch(() => setExtensions([]));
      }
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const connect = async () => {
    setBusy(true);
    try {
      const s = await api<TelephonyState>("/api/v1/owner/telephony", { method: "PUT", json: { domain, apiKey } });
      setState(s);
      setExtensions(s.extensions ?? []);
      setApiKey("");
      toast.success(`OnlinePBX ulandi — ${s.extensions?.length ?? 0} ta ichki raqam topildi`);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const patch = async (body: { defaultTrunk?: string; wssUrl?: string }, done: string) => {
    try {
      setState(await api<TelephonyState>("/api/v1/owner/telephony", { method: "PATCH", json: body }));
      toast.success(done);
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const disconnect = async () => {
    if (!confirm("IP-telefoniya uzilsinmi? Qo‘ng‘iroqlar jurnali saqlanib qoladi.")) return;
    setBusy(true);
    try {
      setState(await api<TelephonyState>("/api/v1/owner/telephony", { method: "DELETE" }));
      setExtensions([]);
      toast.success("IP-telefoniya uzildi");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const assign = async (userId: string, extension: string) => {
    try {
      await api("/api/v1/owner/telephony/extensions", { method: "PUT", json: { userId, extension: extension || null } });
      setState((s) => (s ? { ...s, staff: s.staff.map((u) => (u.id === userId ? { ...u, extension: extension || null } : u)) } : s));
      toast.success(extension ? `Ichki raqam ${extension} biriktirildi` : "Ichki raqam olib tashlandi");
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Nusxa olindi");
    } catch {
      toast.error("Nusxa olib bo‘lmadi — qo‘lda belgilang");
    }
  };

  return (
    <div id="telephony" className="xl:col-span-2 scroll-mt-6">
      <Panel
        title="IP-telefoniya (OnlinePBX)"
        icon={<PhoneCall className="w-4 h-4 text-emerald-500" />}
        action={state?.connected ? <Pill tone="green">Ulangan</Pill> : state ? <Pill>Ulanmagan</Pill> : null}
      >
        {!state ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <p className="text-sm text-[hsl(var(--muted-foreground))]">
                OnlinePBX kabinetida: <b>Integratsiya → API</b> bo‘limidan API kalitini oling. Ulangach, CRM’dagi telefon raqamlari
                bosilganda avval xodim telefoni jiringlaydi, kiruvchi qo‘ng‘iroqda mijoz kartasi ochiladi, suhbatlar yozuvi jurnalda saqlanadi.
              </p>
              <div>
                <label className="text-xs font-medium">ATS domeni</label>
                <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="markaz.onpbx.ru" className={inputCls} />
              </div>
              <div>
                <label className="text-xs font-medium">API kaliti</label>
                <input
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={state.apiKey ? `Saqlangan: ${state.apiKey}` : "API kaliti"}
                  className={inputCls}
                  autoComplete="off"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={connect} disabled={busy || !domain.trim() || (!apiKey.trim() && !state.connected)} className={btnPrimary}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PhoneCall className="w-4 h-4" />}
                  {state.connected ? "Tekshirish va saqlash" : "Ulash"}
                </button>
                {state.connected && (
                  <button onClick={disconnect} disabled={busy} className={btnGhost}>
                    <Unplug className="w-4 h-4" /> Uzish
                  </button>
                )}
              </div>
              {state.webhookUrl && (
                <div className="rounded-xl bg-[hsl(var(--muted))] p-3 text-xs space-y-1.5">
                  <p className="font-medium">
                    Webhook manzili — OnlinePBX’da <b>Integratsiya → Webhook</b> bo‘limiga qo‘shing (barcha qo‘ng‘iroq hodisalari):
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 break-all">{state.webhookUrl}</code>
                    <button onClick={() => copy(state.webhookUrl!)} className="p-1.5 rounded-lg hover:bg-[hsl(var(--card))]" aria-label="Nusxa olish">
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[hsl(var(--muted-foreground))]">
                    Webhook kelmay qolsa ham qo‘ng‘iroqlar ATS tarixidan har 10 daqiqada sinxronlanadi
                    {state.lastSyncAt ? ` (oxirgisi: ${fmtDate(state.lastSyncAt, true)})` : ""}.
                  </p>
                </div>
              )}
            </div>

            <div>
              {state.connected && (
                <div className="mb-5 space-y-3">
                  <div>
                    <label className="text-xs font-medium">Chiquvchi qo‘ng‘iroqlar uchun standart raqam</label>
                    <select
                      value={state.defaultTrunk ?? ""}
                      onChange={(e) => patch({ defaultTrunk: e.target.value }, "Standart raqam saqlandi")}
                      className={inputCls}
                    >
                      <option value="">ATS qoidasi bo‘yicha</option>
                      {trunks.map((t) => (
                        <option key={t.number} value={t.number}>
                          {t.phone || t.number}
                          {t.description && t.description !== t.phone ? ` · ${t.description}` : ""}
                          {t.online ? "" : " (ulanmagan)"}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
                      Operator softfonda boshqa raqamni tanlashi mumkin. Raqamlar OnlinePBX kabinetida ulanadi.
                    </p>
                  </div>
                  <details className="text-xs">
                    <summary className="cursor-pointer text-[hsl(var(--muted-foreground))]">Brauzer softfoni (kengaytirilgan)</summary>
                    <div className="mt-2 space-y-2">
                      <p className="text-[hsl(var(--muted-foreground))]">
                        Odatda bo‘sh qoldiriladi — WebRTC manzilini ATS o‘zi beradi. OnlinePBX qo‘llab-quvvatlash xizmati boshqa manzil bersa, shu yerga kiriting.
                      </p>
                      <div className="flex gap-2">
                        <input value={wss} onChange={(e) => setWss(e.target.value)} placeholder="wss://host:port" className={inputCls} />
                        <button onClick={() => patch({ wssUrl: wss }, "WSS manzil saqlandi")} className={btnGhost}>
                          Saqlash
                        </button>
                      </div>
                    </div>
                  </details>
                </div>
              )}
              <p className="text-sm font-semibold mb-2">Xodimlarning ichki raqamlari</p>
              <p className="text-xs text-[hsl(var(--muted-foreground))] mb-3">
                Ichki raqam biriktirilgan xodim CRM’dan qo‘ng‘iroq qila oladi va o‘ziga kelgan qo‘ng‘iroqlarni ko‘radi.
              </p>
              <div className="space-y-2">
                {state.staff.map((u) => (
                  <div key={u.id} className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{u.name}</p>
                      <p className="text-xs text-[hsl(var(--muted-foreground))]">{u.role === "OWNER" ? "Super admin" : "Operator"}</p>
                    </div>
                    {extensions.length ? (
                      <select
                        value={u.extension ?? ""}
                        onChange={(e) => assign(u.id, e.target.value)}
                        disabled={!state.connected}
                        className={cn(inputCls, "w-40")}
                      >
                        <option value="">— yo‘q —</option>
                        {extensions.map((x) => (
                          <option key={x.num} value={x.num}>
                            {x.num}
                            {x.name ? ` · ${x.name}` : ""}
                          </option>
                        ))}
                        {u.extension && !extensions.some((x) => x.num === u.extension) && <option value={u.extension}>{u.extension}</option>}
                      </select>
                    ) : (
                      <input
                        defaultValue={u.extension ?? ""}
                        placeholder="masalan, 101"
                        disabled={!state.connected}
                        onBlur={(e) => e.target.value !== (u.extension ?? "") && assign(u.id, e.target.value.trim())}
                        className={cn(inputCls, "w-32")}
                      />
                    )}
                  </div>
                ))}
                {!state.staff.length && <p className="text-sm text-[hsl(var(--muted-foreground))]">Xodimlar yo‘q</p>}
              </div>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

/** Oilaviy chegirma: bir ota-ona raqamiga bog‘langan 2+ faol o‘quvchi bo‘lsa, har biriga avtomatik. */
function DiscountsCard() {
  const toast = useStableToast();
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ siblingDiscountPercent: number }>("/api/v1/owner/settings")
      .then((s) => setValue(String(s.siblingDiscountPercent ?? 0)))
      .catch((e) => toast.error(errText(e)));
  }, [toast]);

  const save = async () => {
    setBusy(true);
    try {
      await api("/api/v1/owner/settings", { method: "PUT", json: { siblingDiscountPercent: Number(value) || 0 } });
      toast.success("Chegirma saqlandi");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Chegirmalar" icon={<Percent className="w-4 h-4 text-amber-500" />}>
      {value === null ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            <b>Oilaviy chegirma</b> — bir ota-ona telefoniga bog‘langan ikki va undan ko‘p faol o‘quvchi bo‘lsa, to‘lovda har biriga avtomatik qo‘llanadi.
            Shaxsiy chegirma o‘quvchi kartochkasida beriladi; ikkalasi qo‘shiladi (ko‘pi bilan 90%).
          </p>
          <div className="flex items-center gap-2">
            <input value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 2))} className={cn(inputCls, "w-20")} aria-label="Oilaviy chegirma foizi" />
            <span className="text-sm">%</span>
            <button onClick={save} disabled={busy} className={btnPrimary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
            </button>
          </div>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">Kurslar bo‘yicha tariflar (3, 6, 12 oylik) — Kurslar sahifasida, har bir kurs kartochkasidan.</p>
        </div>
      )}
    </Panel>
  );
}

interface PlanInfo {
  current: string;
  students: number;
  plans: { id: string; label: string; maxStudents: number; monthlyPrice: number }[];
  requests: { id: string; fromPlan: string; toPlan: string; status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"; note: string | null; answer: string | null; createdAt: string }[];
}

/** Tarifni oshirish/tushirish: so‘rov Creator’ga boradi, tasdiqlangach yangi narx va chegara kuchga kiradi. */
function PlanChanger() {
  const toast = useStableToast();
  const [info, setInfo] = useState<PlanInfo | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setInfo(await api<PlanInfo>("/api/v1/owner/plan"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  if (!info) return null;
  const pending = info.requests.find((r) => r.status === "PENDING");
  const last = info.requests.find((r) => r.status === "APPROVED" || r.status === "REJECTED");
  const label = (id: string) => info.plans.find((p) => p.id === id)?.label ?? id;

  const send = async () => {
    if (!choice) return;
    setBusy(true);
    try {
      await api("/api/v1/owner/plan", { method: "POST", json: { toPlan: choice, note } });
      toast.success("So‘rov yuborildi — platforma tasdiqlagach tarif o‘zgaradi");
      setChoice(null);
      setNote("");
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      await api("/api/v1/owner/plan", { method: "DELETE" });
      toast.success("So‘rov bekor qilindi");
      load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 pt-4 border-t border-[hsl(var(--border))]">
      <p className="text-sm font-semibold mb-2">Tarifni o‘zgartirish</p>
      {pending ? (
        <div className="rounded-xl bg-amber-500/10 p-3 text-sm flex items-center justify-between gap-3">
          <span>
            «{label(pending.toPlan)}» tarifiga o‘tish so‘rovi ko‘rib chiqilmoqda ({fmtDate(pending.createdAt)})
          </span>
          <button onClick={cancel} disabled={busy} className={cn(btnGhost, "h-8")}>
            Bekor qilish
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            {info.plans.map((p) => {
              const current = p.id === info.current;
              const tooSmall = info.students > p.maxStudents;
              return (
                <button
                  key={p.id}
                  disabled={current || tooSmall}
                  onClick={() => setChoice(choice === p.id ? null : p.id)}
                  className={cn(
                    "text-left rounded-xl border p-3 disabled:opacity-60",
                    current ? "border-emerald-500 bg-emerald-500/5" : choice === p.id ? "border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/5" : "border-[hsl(var(--border))]"
                  )}
                  title={tooSmall ? `Faol o‘quvchilar (${info.students}) bu tarif chegarasidan ko‘p` : undefined}
                >
                  <p className="font-semibold text-sm flex items-center justify-between">
                    {p.label}
                    {current && <span className="text-[10px] text-emerald-600">joriy</span>}
                  </p>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {som(p.monthlyPrice)}/oy · {p.maxStudents >= 100000 ? "cheksiz" : `${p.maxStudents} o‘quvchi`}
                  </p>
                </button>
              );
            })}
          </div>
          {choice && (
            <div className="mt-3 space-y-2">
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Izoh (ixtiyoriy)" className={inputCls} />
              <button onClick={send} disabled={busy} className={btnPrimary}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} «{label(choice)}» tarifiga o‘tishni so‘rash
              </button>
            </div>
          )}
        </>
      )}
      {last && !pending && (
        <p className="text-xs text-[hsl(var(--muted-foreground))] mt-2">
          Oxirgi so‘rov: «{label(last.toPlan)}» — {last.status === "APPROVED" ? "tasdiqlangan" : "rad etilgan"}
          {last.answer ? ` (${last.answer})` : ""}
        </p>
      )}
    </div>
  );
}

/** Shartnoma shartlari: o‘quvchi shartnomasi PDF'idagi "Shartlar" bo‘limi. */
function ContractCard() {
  const toast = useStableToast();
  const [terms, setTerms] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ contractTerms: string | null }>("/api/v1/owner/settings")
      .then((s) => setTerms(s.contractTerms ?? ""))
      .catch((e) => toast.error(errText(e)));
  }, [toast]);
  const save = async () => {
    setBusy(true);
    try {
      await api("/api/v1/owner/settings", { method: "PUT", json: { contractTerms: terms ?? "" } });
      toast.success("Shartnoma shartlari saqlandi");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Shartnoma" icon={<FileSpreadsheet className="w-4 h-4 text-sky-500" />}>
      {terms === null ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            O‘quvchi kartochkasidagi «Shartnoma (PDF)» shu shartlar bilan tuziladi. Bo‘sh qoldirilsa — standart shartlar.
          </p>
          <textarea value={terms} onChange={(e) => setTerms(e.target.value)} rows={6} placeholder="3.1. Darslar guruh jadvali bo‘yicha o‘tkaziladi..." className={cn(inputCls, "h-auto py-2")} />
          <button onClick={save} disabled={busy} className={btnPrimary}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
          </button>
        </div>
      )}
    </Panel>
  );
}
