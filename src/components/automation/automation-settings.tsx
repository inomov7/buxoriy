"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, BookOpenCheck, Cake, CheckCircle2, Loader2, Plus, Repeat, Send, Trash2 } from "lucide-react";
import { api, btnGhost, btnPrimary, errText, inputCls, Panel, Pill, useStableToast } from "@/components/growth/common";

interface Rule {
  id: string;
  status: string;
  afterHours: number;
  sms: boolean;
  task: boolean;
  text: string;
  enabled: boolean;
}
interface Criterion {
  key: string;
  label: string;
  weight: number;
}
interface State {
  telegramConfigured: boolean;
  smsConfigured: boolean;
  meTelegramLinked: boolean;
  dailyReport: { enabled: boolean; time: string; userIds: string[]; staff: { id: string; name: string; role: string; telegram: boolean }[] };
  followUps: { rules: Rule[]; statuses: { value: string; label: string }[]; defaults: Rule[] };
  birthday: { enabled: boolean; sms: boolean; text: string; promoPercent: number; promoDays: number; defaultText: string; withBirthDate: number; today: string[] };
  script: { text: string; defaultText: string; criteria: Criterion[]; defaultCriteria: Criterion[] };
}

const URL = "/api/v1/owner/automation";

function useSave() {
  const toast = useStableToast();
  const [busy, setBusy] = useState<string | null>(null);
  const save = async (section: string, json: Record<string, unknown>) => {
    setBusy(section);
    try {
      await api(URL, { method: "PUT", json: { section, ...json } });
      toast.success("Saqlandi");
      return true;
    } catch (e) {
      toast.error(errText(e));
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, save };
}

/** Avtomatlashtirish sahifasi: kunlik hisobot, qayta murojaat, tug‘ilgan kun, sotuv skripti. */
export function AutomationSettings() {
  const toast = useStableToast();
  const [s, setS] = useState<State | null>(null);

  const load = useCallback(async () => {
    try {
      setS(await api<State>(URL));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  if (!s) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <DailyReportPanel s={s} />
      <FollowUpsPanel s={s} />
      <BirthdayPanel s={s} />
      <ScriptPanel s={s} />
    </div>
  );
}

function DailyReportPanel({ s }: { s: State }) {
  const toast = useStableToast();
  const { busy, save } = useSave();
  const [r, setR] = useState(s.dailyReport);
  const [preview, setPreview] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const test = async () => {
    setTesting(true);
    try {
      const d = await api<{ text: string; sent: boolean }>(URL, { method: "POST", json: { action: "test-report" } });
      setPreview(d.text);
      toast.success(d.sent ? "Telegram’ingizga yuborildi" : "Hisobot tayyor (Telegram ulanmagan — faqat shu yerda)");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setTesting(false);
    }
  };

  const linkTelegram = async () => {
    try {
      const d = await api<{ url: string }>("/api/v1/telegram/link", { method: "POST" });
      window.open(d.url, "_blank", "noopener");
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const toggle = (id: string) => setR({ ...r, userIds: r.userIds.includes(id) ? r.userIds.filter((x) => x !== id) : [...r.userIds, id] });

  return (
    <Panel title="Egasiga kunlik hisobot (Telegram)" icon={<BarChart3 className="w-4 h-4 text-indigo-500" />}>
      <div className="space-y-4 text-sm">
        <p className="text-[hsl(var(--muted-foreground))]">
          Har kuni belgilangan vaqtda: lidlar manba bo‘yicha va sifati, javob vaqti, qo‘ng‘iroqlar, yangi o‘quvchilar, to‘lovlar (usul bo‘yicha), qaytarishlar, xarajat,
          reklama (1 lid narxi), qarzdorlar, operatorlar reytingi va oy boshidan tushum. CRM’ga kirmasdan kun natijasini ko‘rasiz.
        </p>
        {!s.telegramConfigured && <p className="text-xs text-amber-600">Telegram bot sozlanmagan (.env: TELEGRAM_BOT_TOKEN) — hisobot faqat CRM bildirishnomasida chiqadi.</p>}
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={r.enabled} onChange={(e) => setR({ ...r, enabled: e.target.checked })} />
            <span className="font-semibold">Yoqilgan</span>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold">Yuborish vaqti</span>
            <input type="time" value={r.time} onChange={(e) => setR({ ...r, time: e.target.value })} className={`${inputCls} w-32`} />
          </label>
          {!s.meTelegramLinked && s.telegramConfigured && (
            <button type="button" className={btnGhost} onClick={() => void linkTelegram()}>
              <Send className="w-4 h-4" /> Telegram’imni ulash
            </button>
          )}
        </div>
        <div className="space-y-1">
          <span className="text-xs font-semibold">Kimlarga (hech kim tanlanmasa — barcha super adminlar)</span>
          <div className="flex flex-wrap gap-1.5">
            {r.staff.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => toggle(u.id)}
                className={`px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${r.userIds.includes(u.id) ? "bg-[hsl(var(--primary))] text-white border-[hsl(var(--primary))]" : "border-[hsl(var(--border))]"}`}
                title={u.telegram ? "Telegram ulangan" : "Telegram ulanmagan — faqat CRM bildirishnomasi"}
              >
                {u.name} {u.role === "OWNER" ? "· admin" : "· operator"} {u.telegram ? "✓" : "✕"}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[hsl(var(--muted-foreground))]">✓ — Telegram ulangan. Ulanmaganlar Sozlamalar → Telegram bo‘limida ulaydi.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} disabled={busy === "dailyReport"} onClick={() => void save("dailyReport", { enabled: r.enabled, time: r.time, userIds: r.userIds })}>
            {busy === "dailyReport" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
          </button>
          <button type="button" className={btnGhost} disabled={testing} onClick={() => void test()}>
            {testing && <Loader2 className="w-4 h-4 animate-spin" />} Hozir sinab ko‘rish
          </button>
        </div>
        {preview && <pre className="p-3 rounded-xl bg-[hsl(var(--muted))] text-xs whitespace-pre-wrap font-sans">{preview}</pre>}
      </div>
    </Panel>
  );
}

const hoursText = (h: number) => (h % 24 === 0 ? `${h / 24} kun` : `${h} soat`);

function FollowUpsPanel({ s }: { s: State }) {
  const { busy, save } = useSave();
  const [rules, setRules] = useState<Rule[]>(s.followUps.rules);
  const label = new Map(s.followUps.statuses.map((x) => [x.value, x.label]));
  const set = (i: number, patch: Partial<Rule>) => setRules(rules.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  return (
    <Panel title="Lidlarga avtomatik qayta murojaat" icon={<Repeat className="w-4 h-4 text-emerald-600" />}>
      <div className="space-y-4 text-sm">
        <p className="text-[hsl(var(--muted-foreground))]">
          Pul to‘lab olingan lid unutilmasin: lid ko‘rsatilgan holatga o‘tganidan keyin belgilangan vaqtda mijozga SMS ketadi va/yoki operatorga «qayta aloqa» vazifasi tushadi.
          Holat o‘zgarsa — ketma-ketlik to‘xtaydi. SMS faqat ish vaqtida yuboriladi; qoida yoqilganda eski bazaga ommaviy SMS ketmaydi (faqat oxirgi 3 kunda muddati kelganlar).
        </p>
        {!s.smsConfigured && <p className="text-xs text-amber-600">SMS xizmati (Eskiz) sozlanmagan — SMS qadamlari o‘tkazib yuboriladi, vazifalar ishlaydi.</p>}
        <div className="space-y-2">
          {rules.map((r, i) => (
            <div key={`${r.id}-${i}`} className={`p-3 rounded-xl border space-y-2 ${r.enabled ? "border-emerald-400/60" : "border-[hsl(var(--border))]"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={r.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} />
                  <span className="font-semibold text-xs">{r.enabled ? "Yoqilgan" : "O‘chiq"}</span>
                </label>
                <select value={r.status} onChange={(e) => set(i, { status: e.target.value })} className="h-9 px-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs">
                  {s.followUps.statuses.map((x) => (
                    <option key={x.value} value={x.value}>
                      {x.label}
                    </option>
                  ))}
                </select>
                <span className="text-xs">holatida</span>
                <input
                  type="number"
                  min={1}
                  max={r.afterHours % 24 === 0 ? 180 : 4320}
                  value={r.afterHours % 24 === 0 ? r.afterHours / 24 : r.afterHours}
                  onChange={(e) => set(i, { afterHours: Math.max(1, Math.round(Number(e.target.value) || 1)) * (r.afterHours % 24 === 0 ? 24 : 1) })}
                  className="h-9 w-20 px-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs"
                />
                <select
                  value={r.afterHours % 24 === 0 ? "d" : "h"}
                  onChange={(e) => set(i, { afterHours: e.target.value === "d" ? Math.max(1, Math.round(r.afterHours / 24)) * 24 : Math.max(1, r.afterHours % 24 === 0 ? r.afterHours / 24 : r.afterHours) })}
                  className="h-9 px-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs"
                >
                  <option value="h">soatdan keyin</option>
                  <option value="d">kundan keyin</option>
                </select>
                <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                  <input type="checkbox" checked={r.task} onChange={(e) => set(i, { task: e.target.checked })} /> Operatorga vazifa
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                  <input type="checkbox" checked={r.sms} onChange={(e) => set(i, { sms: e.target.checked })} /> Mijozga SMS
                </label>
                <button type="button" className="ml-auto p-1.5 text-rose-600 cursor-pointer" onClick={() => setRules(rules.filter((_, k) => k !== i))} title="O‘chirish">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                «{label.get(r.status) ?? r.status}» holatiga o‘tgandan {hoursText(r.afterHours)} keyin
                {r.task ? " — operatorga vazifa" : ""}
                {r.sms ? (r.task ? " + SMS" : " — SMS") : ""}
              </p>
              {r.sms && (
                <textarea
                  value={r.text}
                  onChange={(e) => set(i, { text: e.target.value })}
                  rows={2}
                  maxLength={480}
                  placeholder="SMS matni: {ism}, {markaz}, {kurs}, {telefon}"
                  className={`${inputCls} h-auto py-2 text-xs`}
                />
              )}
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
          SMS matnida: <code>{"{ism}"}</code> — mijoz ismi, <code>{"{markaz}"}</code>, <code>{"{kurs}"}</code>, <code>{"{telefon}"}</code> — markaz telefoni (Sozlamalar).
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} disabled={busy === "followUps"} onClick={() => void save("followUps", { rules })}>
            {busy === "followUps" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
          </button>
          <button
            type="button"
            className={btnGhost}
            onClick={() => setRules([...rules, { id: `rule-${Date.now().toString(36)}`, status: "THINKING", afterHours: 24, sms: false, task: true, text: "", enabled: true }])}
          >
            <Plus className="w-4 h-4" /> Qoida qo‘shish
          </button>
          <button type="button" className={btnGhost} onClick={() => confirm("Namuna qoidalar qo‘yilsinmi? (hozirgilari almashtiriladi)") && setRules(s.followUps.defaults)}>
            Namunani tiklash
          </button>
        </div>
      </div>
    </Panel>
  );
}

function BirthdayPanel({ s }: { s: State }) {
  const { busy, save } = useSave();
  const [b, setB] = useState(s.birthday);
  return (
    <Panel title="Tug‘ilgan kun tabriklari" icon={<Cake className="w-4 h-4 text-pink-500" />}>
      <div className="space-y-4 text-sm">
        <p className="text-[hsl(var(--muted-foreground))]">
          Har kuni 09:00 da tug‘ilgan kuni bo‘lgan o‘quvchi va ota-onasiga Telegram tabrigi (ixtiyoriy SMS) va bir martalik chegirma promo kodi. Xodimlarga «bugun tug‘ilgan
          kunlar» ro‘yxati keladi — qo‘ng‘iroq qilib tabriklash uchun. Tug‘ilgan sana o‘quvchi kartasida (Tahrirlash) kiritiladi.
        </p>
        <div className="flex flex-wrap gap-2 text-xs">
          <Pill tone="sky">Sanasi kiritilgan: {b.withBirthDate}</Pill>
          {b.today.length > 0 && <Pill tone="violet">Bugun: {b.today.join(", ")}</Pill>}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={b.enabled} onChange={(e) => setB({ ...b, enabled: e.target.checked })} />
            <span className="font-semibold">Yoqilgan</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={b.sms} onChange={(e) => setB({ ...b, sms: e.target.checked })} />
            <span>SMS ham yuborilsin</span>
            {!s.smsConfigured && <span className="text-[11px] text-amber-600">(SMS sozlanmagan)</span>}
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold">Promo chegirma, %</span>
            <input type="number" min={0} max={50} value={b.promoPercent} onChange={(e) => setB({ ...b, promoPercent: Number(e.target.value) })} className={`${inputCls} w-24`} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold">Amal qilish, kun</span>
            <input type="number" min={1} max={60} value={b.promoDays} onChange={(e) => setB({ ...b, promoDays: Number(e.target.value) })} className={`${inputCls} w-24`} />
          </label>
        </div>
        <textarea value={b.text} onChange={(e) => setB({ ...b, text: e.target.value })} rows={3} maxLength={600} placeholder={b.defaultText} className={`${inputCls} h-auto py-2`} />
        <p className="text-[11px] text-[hsl(var(--muted-foreground))] -mt-2">
          <code>{"{ism}"}</code>, <code>{"{markaz}"}</code>, <code>{"{promo}"}</code> — sovg‘a matni (chegirma 0 bo‘lsa bo‘sh), <code>{"{kod}"}</code> — faqat kod. Bo‘sh qoldirilsa — namuna matn.
        </p>
        <button
          type="button"
          className={btnPrimary}
          disabled={busy === "birthday"}
          onClick={() => void save("birthday", { enabled: b.enabled, sms: b.sms, text: b.text, promoPercent: b.promoPercent, promoDays: b.promoDays })}
        >
          {busy === "birthday" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
        </button>
      </div>
    </Panel>
  );
}

function ScriptPanel({ s }: { s: State }) {
  const { busy, save } = useSave();
  const [text, setText] = useState(s.script.text);
  const [criteria, setCriteria] = useState<Criterion[]>(s.script.criteria);
  const setC = (i: number, patch: Partial<Criterion>) => setCriteria(criteria.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  return (
    <Panel title="Sotuv skripti va qo‘ng‘iroqni baholash" icon={<BookOpenCheck className="w-4 h-4 text-amber-600" />}>
      <div className="space-y-4 text-sm">
        <p className="text-[hsl(var(--muted-foreground))]">
          Skript operatorlarga «Leadlar» sahifasidagi <b>Skript</b> tugmasida ko‘rinadi. Qo‘ng‘iroq yozuvlarini «Qo‘ng‘iroqlar» sahifasida shu mezonlar bo‘yicha baholaysiz — o‘rtacha
          ball «Operatorlar KPI» da chiqadi.
        </p>
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Skript matni (bo‘sh — namuna)</span>
            {!text && (
              <button type="button" className="text-xs text-[hsl(var(--primary))] cursor-pointer" onClick={() => setText(s.script.defaultText)}>
                Namunani qo‘yish
              </button>
            )}
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} maxLength={6000} placeholder={s.script.defaultText} className={`${inputCls} h-auto py-2 text-xs`} />
        </div>
        <div className="space-y-2">
          <span className="text-xs font-semibold">Baholash mezonlari (har biri: Yo‘q / Qisman / Ha; vazn 1–5)</span>
          {criteria.map((c, i) => (
            <div key={c.key} className="flex gap-2 items-center">
              <input value={c.label} onChange={(e) => setC(i, { label: e.target.value })} maxLength={120} className={inputCls} />
              <input type="number" min={1} max={5} value={c.weight} onChange={(e) => setC(i, { weight: Math.min(5, Math.max(1, Math.round(Number(e.target.value) || 1))) })} className={`${inputCls} w-20`} title="Vazn" />
              <button type="button" className="p-1.5 text-rose-600 cursor-pointer" disabled={criteria.length <= 1} onClick={() => setCriteria(criteria.filter((_, k) => k !== i))} title="O‘chirish">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" className={btnGhost} disabled={criteria.length >= 15} onClick={() => setCriteria([...criteria, { key: `c${Date.now().toString(36)}`, label: "", weight: 1 }])}>
              <Plus className="w-4 h-4" /> Mezon qo‘shish
            </button>
            <button type="button" className={btnGhost} onClick={() => setCriteria(s.script.defaultCriteria)}>
              Namunani tiklash
            </button>
          </div>
        </div>
        <button
          type="button"
          className={btnPrimary}
          disabled={busy === "script" || criteria.some((c) => !c.label.trim())}
          onClick={() => void save("script", { text, criteria: criteria.map((c) => ({ ...c, label: c.label.trim() })) })}
        >
          {busy === "script" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
        </button>
      </div>
    </Panel>
  );
}
