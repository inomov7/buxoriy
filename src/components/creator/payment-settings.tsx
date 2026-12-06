"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Loader2, Save, Link2, FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, Panel, Pill, inputCls, btnPrimary, btnGhost } from "@/components/growth/common";

type Source = "db" | "env" | null;
interface Setting {
  key: string;
  secret: boolean;
  value: string | null;
  source: Source;
}
interface SettingsResponse {
  settings: Setting[];
  callbacks: { payme: string; clickPrepare: string; clickComplete: string };
}

interface Field {
  key: string;
  label: string;
  hint?: string;
  placeholder?: string;
}

const PAYME: Field[] = [
  { key: "PAYME_MERCHANT_ID", label: "Merchant ID", hint: "Payme Business → kassa → ID" },
  { key: "PAYME_KEY", label: "Kalit (production)" },
  { key: "PAYME_TEST_KEY", label: "Test kaliti", hint: "Sinov rejimida Payme sandbox shu kalit bilan murojaat qiladi" },
  { key: "PAYME_CHECKOUT_URL", label: "Checkout manzili", placeholder: "bo‘sh — rejimga qarab avtomatik" },
  { key: "PAYME_IKPU_CODE", label: "MXIK (IKPU) kodi", hint: "Fiskal chek kerak bo‘lsa" },
  { key: "PAYME_PACKAGE_CODE", label: "Qadoq kodi" },
  { key: "PAYME_VAT_PERCENT", label: "QQS, %", placeholder: "0" },
];
const CLICK: Field[] = [
  { key: "CLICK_SERVICE_ID", label: "Service ID" },
  { key: "CLICK_MERCHANT_ID", label: "Merchant ID" },
  { key: "CLICK_SECRET_KEY", label: "Secret key" },
  { key: "CLICK_MERCHANT_USER_ID", label: "Merchant user ID", hint: "Ixtiyoriy" },
];
const COMMON: Field[] = [
  { key: "PLATFORM_COMMISSION_PERCENT", label: "Platforma komissiyasi, %", hint: "Markazga alohida stavka qo‘yilmagan bo‘lsa", placeholder: "0" },
  { key: "PAYMENT_RETURN_URL", label: "To‘lovdan keyin qaytish manzili", hint: "Ixtiyoriy: https://... yoki ilova sxemasi" },
];

const SOURCE: Record<string, { label: string; tone: "green" | "sky" | "muted" }> = {
  db: { label: "Panelda", tone: "green" },
  env: { label: "Server env", tone: "sky" },
  none: { label: "Kiritilmagan", tone: "muted" },
};

/** Creator: platformaning yagona Click/Payme merchant sozlamalari. Maxfiy kalitlar faqat niqoblangan ko‘rinadi. */
export function PaymentSettings() {
  const toast = useStableToast();
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [clear, setClear] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const apply = useCallback((res: SettingsResponse) => {
    setData(res);
    // Faqat panelda saqlangan oddiy qiymatlar inputga qo‘yiladi; maxfiylar doim bo‘sh (bo‘sh = o‘zgarmaydi)
    setForm(Object.fromEntries(res.settings.map((s) => [s.key, !s.secret && s.source === "db" ? s.value ?? "" : ""])));
    setClear([]);
  }, []);

  useEffect(() => {
    api<SettingsResponse>("/api/v1/creator/payment-settings")
      .then(apply)
      .catch((e) => toast.error(errText(e)));
  }, [apply, toast]);

  const byKey = new Map((data?.settings ?? []).map((s) => [s.key, s]));
  const testMode = byKey.get("PAYMENT_TEST_MODE")?.value === "1";
  const formTest = form.PAYMENT_TEST_MODE ? form.PAYMENT_TEST_MODE === "1" : testMode;

  const save = async () => {
    setSaving(true);
    try {
      const res = await api<SettingsResponse & { changed: string[] }>("/api/v1/creator/payment-settings", {
        method: "PUT",
        json: { values: { ...form, PAYMENT_TEST_MODE: formTest ? "1" : "0" }, clear },
      });
      apply(res);
      toast.success(res.changed.length ? "Sozlamalar saqlandi" : "O‘zgarish yo‘q");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSaving(false);
    }
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => toast.success("Nusxa olindi"),
      () => toast.error("Nusxa olib bo‘lmadi")
    );
  };

  const renderField = (f: Field) => {
    const s = byKey.get(f.key);
    const src = SOURCE[s?.source ?? "none"];
    const clearing = clear.includes(f.key);
    let placeholder = f.placeholder ?? "";
    if (s?.secret && s.value) placeholder = `${s.value} — yangisini kiritsangiz almashadi`;
    else if (s?.source === "env" && s.value) placeholder = `env: ${s.value}`;
    return (
      <label key={f.key} className="block space-y-1.5">
        <span className="flex items-center justify-between gap-2 text-sm font-medium text-[hsl(var(--foreground))]">
          <span className="flex items-center gap-1.5">
            {s?.secret && <KeyRound className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />}
            {f.label}
          </span>
          <Pill tone={src.tone}>{src.label}</Pill>
        </span>
        <input
          className={cn(inputCls, clearing && "opacity-50")}
          type={s?.secret ? "password" : "text"}
          autoComplete="off"
          spellCheck={false}
          disabled={clearing}
          value={form[f.key] ?? ""}
          placeholder={placeholder}
          onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
        />
        <span className="flex items-center justify-between gap-2 text-xs text-[hsl(var(--muted-foreground))]">
          <span>{f.hint}</span>
          {s?.secret && s.source === "db" && (
            <button
              type="button"
              className="underline cursor-pointer"
              onClick={() => setClear((c) => (clearing ? c.filter((k) => k !== f.key) : [...c, f.key]))}
            >
              {clearing ? "Bekor qilish" : "Paneldan o‘chirish"}
            </button>
          )}
        </span>
      </label>
    );
  };

  if (!data) {
    return (
      <Panel title="Merchant sozlamalari">
        <Loader2 className="w-6 h-6 animate-spin" />
      </Panel>
    );
  }

  const callbacks: [string, string][] = [
    ["Payme — Endpoint URL", data.callbacks.payme],
    ["Click — Prepare URL", data.callbacks.clickPrepare],
    ["Click — Complete URL", data.callbacks.clickComplete],
  ];

  return (
    <div className="space-y-6">
      <Panel title="Callback manzillari" icon={<Link2 className="w-4 h-4" />}>
        <p className="text-sm text-[hsl(var(--muted-foreground))] mb-3">
          Shu manzillarni Payme Business va Click Merchant kabinetiga kiriting. Payme’da hisob maydoni:{" "}
          <code className="font-mono">order_id</code>.
        </p>
        <div className="space-y-2">
          {callbacks.map(([label, url]) => (
            <div key={label} className="flex flex-col sm:flex-row sm:items-center gap-2">
              <span className="text-sm font-medium sm:w-48 shrink-0">{label}</span>
              <code className="flex-1 min-w-0 truncate rounded-lg bg-[hsl(var(--muted))] px-3 py-2 text-xs font-mono">{url}</code>
              <button type="button" className={btnGhost} onClick={() => copy(url)}>
                <Copy className="w-4 h-4" /> Nusxa
              </button>
            </div>
          ))}
        </div>
      </Panel>

      <Panel
        title="Merchant sozlamalari"
        icon={<KeyRound className="w-4 h-4" />}
        action={
          <label className="flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
            <FlaskConical className={cn("w-4 h-4", formTest ? "text-amber-600" : "text-[hsl(var(--muted-foreground))]")} />
            Sinov rejimi
            <input
              type="checkbox"
              className="w-4 h-4 accent-amber-600"
              checked={formTest}
              onChange={(e) => setForm((prev) => ({ ...prev, PAYMENT_TEST_MODE: e.target.checked ? "1" : "0" }))}
            />
          </label>
        }
      >
        {testMode && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Sinov rejimi yoqilgan: Payme to‘lovlari checkout.test.paycom.uz orqali va test kaliti bilan o‘tadi.
          </div>
        )}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="space-y-4">
            <h3 className="font-semibold">Payme</h3>
            {PAYME.map(renderField)}
          </div>
          <div className="space-y-4">
            <h3 className="font-semibold">Click</h3>
            {CLICK.map(renderField)}
          </div>
          <div className="space-y-4">
            <h3 className="font-semibold">Umumiy</h3>
            {COMMON.map(renderField)}
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              Maxfiy kalitlar bazada shifrlangan holda saqlanadi va bu yerda to‘liq ko‘rsatilmaydi. Bo‘sh qoldirilgan maxfiy
              maydon eski qiymatni saqlaydi; oddiy maydonni bo‘shatsangiz server env qiymati ishlatiladi.
            </p>
          </div>
        </div>
        <div className="mt-6 flex justify-end">
          <button type="button" className={btnPrimary} onClick={save} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Saqlash
          </button>
        </div>
      </Panel>
    </div>
  );
}
