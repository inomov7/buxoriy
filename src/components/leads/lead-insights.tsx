"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, BadgeX, CircleHelp, GraduationCap, Loader2, Megaphone } from "lucide-react";
import { api, ago, errText, fmtDate, Pill, useStableToast } from "@/components/growth/common";
import { cn } from "@/lib/utils";

export type LeadQuality = "UNRATED" | "QUALIFIED" | "UNQUALIFIED";

interface Insights {
  quality: LeadQuality;
  qualityReason: string | null;
  qualityAt: string | null;
  qualityBy: string | null;
  ad: {
    channel: string;
    platform: string | null;
    pageName: string | null;
    formName: string | null;
    campaignName: string | null;
    adsetName: string | null;
    adName: string | null;
    submittedAt: string | null;
    answers: { key: string; value: string }[];
  } | null;
  student: {
    groups: { id: string; name: string; course: string; teacher: string | null }[];
    payments: { id: string; amount: number; status: string; date: string; course: string; group: string | null; teacher: string | null }[];
  } | null;
}

/** Sifatsiz lid sabablari (reklama auditoriyasini to‘g‘rilash uchun eng ko‘p uchraydiganlari). */
export const UNQUALIFIED_REASONS = [
  "Telefon noto‘g‘ri yoki o‘chiq",
  "Qiziqmagan / tasodifan bosgan",
  "Yoshi mos emas",
  "Boshqa shahar / viloyat",
  "Narx qimmat",
  "Kurs yo‘q / boshqa yo‘nalish",
  "Takroriy lid",
  "Spam / soxta ma’lumot",
];

const PLATFORM: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", messenger: "Messenger", whatsapp: "WhatsApp" };

function humanize(key: string) {
  const known: Record<string, string> = { full_name: "Ism familiya", first_name: "Ism", last_name: "Familiya", phone_number: "Telefon", email: "Email", city: "Shahar" };
  return known[key] ?? key.replace(/[_?]+/g, " ").trim();
}

export function QualityBadge({ quality }: { quality?: LeadQuality | null }) {
  if (quality === "QUALIFIED") return <Pill tone="green">✓ Sifatli</Pill>;
  if (quality === "UNQUALIFIED") return <Pill tone="red">✕ Sifatsiz</Pill>;
  return null;
}

/** Lid kartochkasidagi blok: sifat, reklama ma'lumoti, formadagi javoblar, o‘quvchi bo‘lsa — guruh/ustoz. */
export function LeadInsights({ leadId, apiBase, onQualityChange }: { leadId: string; apiBase: string; onQualityChange?: (q: LeadQuality) => void }) {
  const toast = useStableToast();
  const [data, setData] = useState<Insights | null>(null);
  const [saving, setSaving] = useState(false);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api<Insights>(`${apiBase}/${leadId}`));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [apiBase, leadId, toast]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const setQuality = async (quality: LeadQuality, qualityReason?: string) => {
    setSaving(true);
    try {
      await api(`${apiBase}/${leadId}`, { method: "PATCH", json: { quality, qualityReason } });
      setAskReason(false);
      setReason("");
      onQualityChange?.(quality);
      await load();
      toast.success(quality === "QUALIFIED" ? "Sifatli deb belgilandi" : quality === "UNQUALIFIED" ? "Sifatsiz deb belgilandi" : "Baho olib tashlandi");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSaving(false);
    }
  };

  if (!data) {
    return (
      <div className="p-4 rounded-2xl border border-[hsl(var(--border))] flex justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-[hsl(var(--muted-foreground))]" />
      </div>
    );
  }

  const ad = data.ad;
  const btn = "flex-1 inline-flex items-center justify-center gap-1.5 h-9 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-50 transition-colors";
  return (
    <div className="space-y-3">
      {/* Sifat */}
      <div className="p-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-[hsl(var(--foreground))]">Lid sifati</h4>
          {data.qualityAt && (
            <span className="text-[11px] text-[hsl(var(--muted-foreground))]">
              {data.qualityBy ? `${data.qualityBy} · ` : ""}
              {ago(data.qualityAt)}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setQuality("QUALIFIED")}
            className={cn(btn, data.quality === "QUALIFIED" ? "bg-emerald-600 border-emerald-600 text-white" : "border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-400 dark:hover:bg-emerald-950/30")}
          >
            <BadgeCheck className="w-4 h-4" /> Sifatli
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setAskReason(true)}
            className={cn(btn, data.quality === "UNQUALIFIED" ? "bg-rose-600 border-rose-600 text-white" : "border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/30")}
          >
            <BadgeX className="w-4 h-4" /> Sifatsiz
          </button>
          {data.quality !== "UNRATED" && (
            <button type="button" disabled={saving} onClick={() => setQuality("UNRATED")} className={cn(btn, "flex-none px-3 border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]")} title="Bahoni olib tashlash">
              <CircleHelp className="w-4 h-4" />
            </button>
          )}
        </div>
        {data.quality === "UNQUALIFIED" && data.qualityReason && !askReason && <p className="text-xs text-rose-700 dark:text-rose-400">Sabab: {data.qualityReason}</p>}
        {data.quality === "QUALIFIED" && data.qualityReason && <p className="text-xs text-emerald-700 dark:text-emerald-400">{data.qualityReason}</p>}
        {askReason && (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-semibold text-[hsl(var(--foreground))]">Nega sifatsiz?</p>
            <div className="flex flex-wrap gap-1.5">
              {UNQUALIFIED_REASONS.map((r) => (
                <button key={r} type="button" disabled={saving} onClick={() => setQuality("UNQUALIFIED", r)} className="px-2.5 py-1 rounded-lg border border-[hsl(var(--border))] text-xs hover:border-rose-400 hover:text-rose-700 cursor-pointer">
                  {r}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Boshqa sabab…" className="flex-1 h-9 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs" />
              <button type="button" disabled={saving || reason.trim().length < 2} onClick={() => setQuality("UNQUALIFIED", reason.trim())} className="h-9 px-3 rounded-xl bg-rose-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer">
                Saqlash
              </button>
              <button type="button" onClick={() => setAskReason(false)} className="h-9 px-3 rounded-xl border border-[hsl(var(--border))] text-xs cursor-pointer">
                Bekor
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Reklama */}
      {ad && (
        <div className="p-4 rounded-2xl border border-pink-500/25 bg-gradient-to-br from-pink-500/5 to-violet-500/5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-[hsl(var(--foreground))] flex items-center gap-1.5">
              <Megaphone className="w-4 h-4 text-pink-500" />
              {ad.channel === "meta"
                ? `${PLATFORM[ad.platform ?? ""] ?? "Meta"} reklamasi`
                : ad.channel === "website"
                  ? "Sayt orqali"
                  : ad.channel === "api"
                    ? "API orqali"
                    : ad.channel === "tiktok"
                      ? "TikTok reklamasi"
                      : ad.channel === "direct"
                        ? "Direct xabar"
                        : "Webhook orqali"}
            </h4>
            {ad.submittedAt && <span className="text-[11px] text-[hsl(var(--muted-foreground))]">{fmtDate(ad.submittedAt, true)}</span>}
          </div>
          <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-xs">
            {(
              [
                ["Kampaniya", ad.campaignName],
                ["Auditoriya", ad.adsetName],
                ["Reklama", ad.adName],
                ["Forma", ad.formName],
                ["Sahifa", ad.pageName],
              ] as const
            )
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-[hsl(var(--muted-foreground))]">{k}</dt>
                  <dd className="font-semibold text-[hsl(var(--foreground))] break-words">{v}</dd>
                </div>
              ))}
          </dl>
          {ad.answers.length > 0 && (
            <div className="pt-2 border-t border-[hsl(var(--border))] space-y-1">
              <p className="text-[11px] font-bold uppercase text-[hsl(var(--muted-foreground))]">Formadagi javoblar</p>
              {ad.answers.map((a, i) => (
                <div key={i} className="text-xs">
                  <span className="text-[hsl(var(--muted-foreground))]">{humanize(a.key)}:</span> <span className="font-medium text-[hsl(var(--foreground))]">{a.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* O‘quvchi: guruh va ustoz, to‘lovlar biriktiruvi */}
      {data.student && (
        <div className="p-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] space-y-2">
          <h4 className="text-sm font-bold text-[hsl(var(--foreground))] flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4 text-indigo-500" /> O‘quvchi biriktiruvi
          </h4>
          {data.student.groups.length ? (
            data.student.groups.map((g) => (
              <div key={g.id} className="text-xs flex items-center justify-between gap-2">
                <span className="text-[hsl(var(--foreground))] font-semibold">
                  {g.name} <span className="font-normal text-[hsl(var(--muted-foreground))]">· {g.course}</span>
                </span>
                <span className="text-indigo-600 dark:text-indigo-400 font-semibold">{g.teacher ?? "—"}</span>
              </div>
            ))
          ) : (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">Hali guruhga qo‘shilmagan</p>
          )}
          {data.student.payments.length > 0 && (
            <div className="pt-2 border-t border-[hsl(var(--border))] space-y-1">
              <p className="text-[11px] font-bold uppercase text-[hsl(var(--muted-foreground))]">To‘lovlar</p>
              {data.student.payments.map((p) => (
                <div key={p.id} className="text-xs flex items-center justify-between gap-2">
                  <span className={p.status === "REFUNDED" ? "line-through text-[hsl(var(--muted-foreground))]" : "text-[hsl(var(--foreground))]"}>
                    {fmtDate(p.date)} · {p.amount.toLocaleString("ru-RU")} so‘m
                  </span>
                  <span className="text-[hsl(var(--muted-foreground))] text-right">{p.teacher ? `${p.teacher}${p.group ? ` (${p.group})` : ""}` : "Ustoz biriktirilmagan"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
