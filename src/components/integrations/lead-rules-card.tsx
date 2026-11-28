"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Timer } from "lucide-react";
import { api, btnPrimary, errText, inputCls, Panel, useStableToast } from "@/components/growth/common";

interface Rules {
  assignMode: "off" | "round_robin" | "least_loaded";
  operatorIds: string[];
  slaMinutes: number;
  reassignMinutes: number;
  workStart: string;
  workEnd: string;
  autoReply: boolean;
  autoReplyText: string;
  waitlistAutoOffer: boolean;
  waitlistOfferText: string;
}

const DEFAULT_REPLY = "Assalomu alaykum, {ism}! {markaz}ga arizangiz qabul qilindi. 10 daqiqa ichida qo‘ng‘iroq qilamiz.";
const DEFAULT_OFFER = "Assalomu alaykum, {ism}! {markaz}: «{guruh}» guruhida joy bo‘shadi. Yozilish uchun qo‘ng‘iroq qiling.";

/** Yangi lidlar bilan ishlash tezligi: avtomatik biriktirish, javob vaqti (SLA), avtomatik SMS, kutish ro‘yxati taklifi. */
export function LeadRulesCard() {
  const toast = useStableToast();
  const [r, setR] = useState<Rules | null>(null);
  const [operators, setOperators] = useState<{ id: string; name: string }[]>([]);
  const [sms, setSms] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api<{ rules: Rules; operators: { id: string; name: string }[]; smsConfigured: boolean }>("/api/v1/owner/integrations/lead-rules");
      setR(d.rules);
      setOperators(d.operators);
      setSms(d.smsConfigured);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const save = async () => {
    if (!r) return;
    // Bo‘sh matnli toggle yoqilgan bo‘lsa — namuna matn bilan saqlanadi
    const body: Rules = {
      ...r,
      autoReplyText: r.autoReply && !r.autoReplyText ? DEFAULT_REPLY : r.autoReplyText,
      waitlistOfferText: r.waitlistAutoOffer && !r.waitlistOfferText ? DEFAULT_OFFER : r.waitlistOfferText,
    };
    setBusy(true);
    try {
      await api("/api/v1/owner/integrations/lead-rules", { method: "PUT", json: body });
      setR(body);
      toast.success("Qoidalar saqlandi");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!r) {
    return (
      <Panel title="Lidlarni qabul qilish qoidalari" icon={<Timer className="w-4 h-4 text-amber-500" />}>
        <Loader2 className="w-5 h-5 animate-spin" />
      </Panel>
    );
  }
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setR({ ...r, [k]: v });
  const toggleOp = (id: string) => set("operatorIds", r.operatorIds.includes(id) ? r.operatorIds.filter((x) => x !== id) : [...r.operatorIds, id]);

  return (
    <Panel title="Lidlarni qabul qilish qoidalari" icon={<Timer className="w-4 h-4 text-amber-500" />}>
      <div className="space-y-5 text-sm">
        <p className="text-[hsl(var(--muted-foreground))]">
          Reklama lidi tez soviydi: 5 daqiqada qo‘ng‘iroq qilinsa sotuv bir necha barobar yuqori. Yangi lid (Instagram, Facebook, sayt, Telegram) avtomatik operatorga beriladi,
          javob berilmasa — ogohlantiriladi va boshqa operatorga o‘tadi.
        </p>

        <div className="grid sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-semibold">Avtomatik biriktirish</span>
            <select value={r.assignMode} onChange={(e) => set("assignMode", e.target.value as Rules["assignMode"])} className={inputCls}>
              <option value="off">O‘chiq — operatorlar o‘zlari oladi</option>
              <option value="round_robin">Navbat bilan (aylanma)</option>
              <option value="least_loaded">Eng kam band operatorga</option>
            </select>
          </label>
          <div className="space-y-1">
            <span className="text-xs font-semibold">Qatnashadigan operatorlar</span>
            <div className="flex flex-wrap gap-1.5">
              {operators.length === 0 && <span className="text-xs text-[hsl(var(--muted-foreground))]">Faol operator yo‘q</span>}
              {operators.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => toggleOp(o.id)}
                  className={`px-2.5 py-1 rounded-lg border text-xs cursor-pointer ${r.operatorIds.includes(o.id) ? "bg-[hsl(var(--primary))] text-white border-[hsl(var(--primary))]" : "border-[hsl(var(--border))]"}`}
                >
                  {o.name}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[hsl(var(--muted-foreground))]">Hech kim tanlanmasa — barcha faol operatorlar.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-semibold">Ogohlantirish (daq.)</span>
            <input type="number" min={1} max={240} value={r.slaMinutes} onChange={(e) => set("slaMinutes", Number(e.target.value))} className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold">Boshqaga o‘tkazish (daq.)</span>
            <input type="number" min={2} max={1440} value={r.reassignMinutes} onChange={(e) => set("reassignMinutes", Number(e.target.value))} className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold">Ish boshlanishi</span>
            <input type="time" value={r.workStart} onChange={(e) => set("workStart", e.target.value)} className={inputCls} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-semibold">Ish tugashi</span>
            <input type="time" value={r.workEnd} onChange={(e) => set("workEnd", e.target.value)} className={inputCls} />
          </label>
        </div>
        <p className="text-[11px] text-[hsl(var(--muted-foreground))] -mt-3">
          Vaqt faqat ish soatlarida hisoblanadi: kechasi tushgan lid uchun ogohlantirish ertalab ish boshlanganda keladi. Lid ko‘pi bilan 3 marta boshqa operatorga o‘tadi.
        </p>

        <div className="space-y-2 pt-3 border-t border-[hsl(var(--border))]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={r.autoReply} onChange={(e) => set("autoReply", e.target.checked)} />
            <span className="font-semibold">Yangi lidga avtomatik SMS</span>
            {!sms && <span className="text-[11px] text-amber-600">(SMS xizmati sozlanmagan — yuborilmaydi)</span>}
          </label>
          {r.autoReply && (
            <>
              <textarea value={r.autoReplyText || DEFAULT_REPLY} onChange={(e) => set("autoReplyText", e.target.value)} rows={2} maxLength={480} className={`${inputCls} h-auto py-2`} />
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                <code>{"{ism}"}</code> — mijoz ismi, <code>{"{markaz}"}</code> — markaz nomi. Bir raqamga kuniga bir marta.
              </p>
            </>
          )}
        </div>

        <div className="space-y-2 pt-3 border-t border-[hsl(var(--border))]">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={r.waitlistAutoOffer} onChange={(e) => set("waitlistAutoOffer", e.target.checked)} />
            <span className="font-semibold">Guruhda joy bo‘shasa — kutish ro‘yxatidagilarga SMS taklif</span>
          </label>
          {r.waitlistAutoOffer && (
            <>
              <textarea value={r.waitlistOfferText || DEFAULT_OFFER} onChange={(e) => set("waitlistOfferText", e.target.value)} rows={2} maxLength={480} className={`${inputCls} h-auto py-2`} />
              <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                <code>{"{ism}"}</code>, <code>{"{guruh}"}</code>, <code>{"{kurs}"}</code>, <code>{"{markaz}"}</code>. Bo‘sh joy soniga qarab navbatdagi birinchi kishilarga yuboriladi.
              </p>
            </>
          )}
        </div>

        <button
          className={btnPrimary}
          disabled={busy}
          onClick={() => void save()}
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Saqlash
        </button>
      </div>
    </Panel>
  );
}
