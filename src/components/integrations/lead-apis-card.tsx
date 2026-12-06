"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Link2, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { ago, api, btnGhost, btnPrimary, errText, inputCls, Panel, Pill, useStableToast } from "@/components/growth/common";

interface Key {
  id: string;
  name: string;
  source: string;
  courseId: string | null;
  courseName: string | null;
  isActive: boolean;
  secretSet: boolean;
  url: string;
  qualityUrl: string;
  leadCount: number;
  last7d: number;
  lastLeadAt: string | null;
}
interface State {
  sources: string[];
  courses: { id: string; name: string }[];
  keys: Key[];
}

const SOURCE: Record<string, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
  TELEGRAM: "Telegram",
  WEBSITE: "Sayt",
  ADVERTISEMENT: "Reklama",
  PHONE: "Telefon",
  REFERRAL: "Tavsiya",
  OTHER: "Boshqa (tanadagi «source» bo‘yicha)",
};

const URL_ = "/api/v1/owner/integrations/lead-apis";

/** Admin xohlagancha lid API manzili yaratadi: har biri o‘z nomi, manbasi, kursi va kaliti bilan. */
export function LeadApisCard() {
  const toast = useStableToast();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", source: "INSTAGRAM", courseId: "" });
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setS(await api<State>(URL_));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };
  const copy = (v: string) => navigator.clipboard.writeText(v).then(() => toast.success("Nusxalandi"), () => toast.error("Nusxalab bo‘lmadi"));
  const patch = (id: string, json: Record<string, unknown>) => api(`${URL_}/${id}`, { method: "PATCH", json });

  const title = "Lid API manzillari";
  const icon = <Link2 className="w-4 h-4 text-indigo-500" />;
  if (!s) {
    return (
      <Panel title={title} icon={icon}>
        <Loader2 className="w-5 h-5 animate-spin" />
      </Panel>
    );
  }
  return (
    <Panel title={title} icon={icon}>
      <div className="space-y-4 text-sm">
        <p className="text-[hsl(var(--muted-foreground))]">
          Har bir reklama, sayt formasi yoki tashqi xizmat (Zapier, Make, Albato, boshqa CRM) uchun alohida manzil yarating. Kelgan lid tanlangan manba va kursga avtomatik
          bog‘lanadi, hisobotda esa qaysi manzildan kelgani ko‘rinadi. Kerak bo‘lmasa — o‘chirib qo‘ying yoki o‘chirib tashlang.
        </p>

        {/* Yangi manzil */}
        <div className="grid sm:grid-cols-[1fr,160px,180px,auto] gap-2 items-end p-3 rounded-xl border border-dashed border-[hsl(var(--border))]">
          <label className="space-y-1">
            <span className="text-xs font-semibold">Nomi</span>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={80} placeholder="Masalan: Instagram target — IELTS" className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold">Manba</span>
            <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className={inputCls}>
              {s.sources.map((x) => (
                <option key={x} value={x}>
                  {SOURCE[x] ?? x}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold">Kurs (ixtiyoriy)</span>
            <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} className={inputCls}>
              <option value="">Javobdan aniqlansin</option>
              {s.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={btnPrimary}
            disabled={busy === "create" || form.name.trim().length < 2}
            onClick={() =>
              void run("create", async () => {
                await api(URL_, { method: "POST", json: form });
                setForm({ name: "", source: form.source, courseId: "" });
              }, "Manzil yaratildi")
            }
          >
            {busy === "create" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Yaratish
          </button>
        </div>

        {s.keys.length === 0 && <p className="text-xs text-[hsl(var(--muted-foreground))]">Hali manzil yaratilmagan.</p>}
        <div className="space-y-3">
          {s.keys.map((k) => (
            <div key={k.id} className={`p-3 rounded-xl border ${k.isActive ? "border-[hsl(var(--border))]" : "border-dashed border-[hsl(var(--border))] opacity-70"} space-y-2`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold flex flex-wrap items-center gap-2">
                    {k.name}
                    <Pill tone="sky">{SOURCE[k.source]?.split(" (")[0] ?? k.source}</Pill>
                    {k.courseName && <Pill tone="violet">{k.courseName}</Pill>}
                    {k.isActive ? <Pill tone="green">Faol</Pill> : <Pill tone="red">O‘chiq</Pill>}
                    {k.secretSet && <Pill>imzo bilan</Pill>}
                  </p>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    Jami {k.leadCount} lid · 7 kunda {k.last7d}
                    {k.lastLeadAt ? ` · oxirgisi ${ago(k.lastLeadAt)}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnGhost} disabled={!!busy} onClick={() => void run(`t:${k.id}`, () => patch(k.id, { isActive: !k.isActive }), k.isActive ? "O‘chirildi" : "Yoqildi")}>
                    {k.isActive ? "O‘chirish" : "Yoqish"}
                  </button>
                  <button type="button" className={btnGhost} onClick={() => setOpen(open === k.id ? null : k.id)}>
                    {open === k.id ? "Yopish" : "Sozlash"}
                  </button>
                  <button
                    type="button"
                    className={`${btnGhost} text-rose-600`}
                    disabled={!!busy}
                    title="Butunlay o‘chirish"
                    onClick={() => confirm(`«${k.name}» manzili o‘chirilsinmi? U orqali lid kelmay qoladi (kelganlari CRM’da qoladi).`) && void run(`d:${k.id}`, () => api(`${URL_}/${k.id}`, { method: "DELETE" }), "O‘chirildi")}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex gap-2">
                <input readOnly value={k.url} onFocus={(e) => e.target.select()} className={`${inputCls} font-mono text-xs`} />
                <button type="button" className={btnGhost} title="Nusxa olish" onClick={() => copy(k.url)}>
                  <Copy className="w-4 h-4" />
                </button>
              </div>

              {open === k.id && <KeySettings k={k} s={s} busy={busy} run={run} patch={patch} copy={copy} />}
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

function KeySettings({
  k,
  s,
  busy,
  run,
  patch,
  copy,
}: {
  k: Key;
  s: State;
  busy: string | null;
  run: (key: string, fn: () => Promise<unknown>, ok: string) => Promise<void>;
  patch: (id: string, json: Record<string, unknown>) => Promise<unknown>;
  copy: (v: string) => void;
}) {
  const [edit, setEdit] = useState({ name: k.name, source: k.source, courseId: k.courseId ?? "" });
  const [secret, setSecret] = useState("");
  const example = `curl -X POST "${k.url}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"Ali Valiyev","phone":"+998901234567","campaign":"Kuzgi aksiya","form":"IELTS ariza","external_id":"123"}'`;
  return (
    <div className="pt-3 border-t border-[hsl(var(--border))] space-y-3">
      <div className="grid sm:grid-cols-[1fr,160px,180px,auto] gap-2 items-end">
        <label className="space-y-1">
          <span className="text-xs font-semibold">Nomi</span>
          <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={80} className={inputCls} />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold">Manba</span>
          <select value={edit.source} onChange={(e) => setEdit({ ...edit, source: e.target.value })} className={inputCls}>
            {s.sources.map((x) => (
              <option key={x} value={x}>
                {SOURCE[x] ?? x}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-semibold">Kurs</span>
          <select value={edit.courseId} onChange={(e) => setEdit({ ...edit, courseId: e.target.value })} className={inputCls}>
            <option value="">Javobdan aniqlansin</option>
            {s.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={btnPrimary} disabled={!!busy || edit.name.trim().length < 2} onClick={() => void run(`e:${k.id}`, () => patch(k.id, edit), "Saqlandi")}>
          Saqlash
        </button>
      </div>

      <div className="space-y-1">
        <p className="text-xs font-semibold">Sifat API (lidni sifatli/sifatsiz belgilash)</p>
        <div className="flex gap-2">
          <input readOnly value={k.qualityUrl} onFocus={(e) => e.target.select()} className={`${inputCls} font-mono text-xs`} />
          <button type="button" className={btnGhost} onClick={() => copy(k.qualityUrl)}>
            <Copy className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[11px] text-[hsl(var(--muted-foreground))]">{'POST {"phone" | "lead_id" | "external_id", "quality": "qualified" | "unqualified", "reason"}'}</p>
      </div>

      <div className="space-y-1">
        <p className="text-xs font-semibold">Namuna so‘rov</p>
        <pre className="p-2 rounded-lg bg-[hsl(var(--muted))] text-[11px] overflow-x-auto whitespace-pre">{example}</pre>
        <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
          Maydonlar: name, phone, email, course, campaign, adset, ad, form, external_id (takrorlanmaslik uchun), note, utm_*, Meta formatidagi field_data. Boshqa maydonlar lid izohiga
          «javob» bo‘lib tushadi.
        </p>
      </div>

      <div className="space-y-1">
        <p className="text-xs font-semibold flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5" /> Imzo siri (ixtiyoriy) {k.secretSet ? <Pill tone="green">o‘rnatilgan</Pill> : null}
        </p>
        <div className="flex flex-wrap gap-2">
          <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" placeholder="Berilsa: X-Signature = HMAC-SHA256(tana) majburiy" className={`${inputCls} flex-1 min-w-[200px]`} />
          <button type="button" className={btnGhost} disabled={!!busy || secret.trim().length < 8} onClick={() => void run(`s:${k.id}`, async () => { await patch(k.id, { action: "secret", secret }); setSecret(""); }, "Imzo siri saqlandi")}>
            Saqlash
          </button>
          {k.secretSet && (
            <button type="button" className={btnGhost} disabled={!!busy} onClick={() => void run(`s0:${k.id}`, () => patch(k.id, { action: "secret", secret: "" }), "Imzo siri o‘chirildi")}>
              Olib tashlash
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        className={btnGhost}
        disabled={!!busy}
        onClick={() => confirm("Yangi kalit yaratilsinmi? Eski manzil darhol ishlamay qoladi — ulangan xizmatlarda yangilash kerak.") && void run(`r:${k.id}`, () => patch(k.id, { action: "rotate" }), "Yangi manzil yaratildi")}
      >
        <RefreshCw className="w-4 h-4" /> Kalitni almashtirish
      </button>
    </div>
  );
}
