"use client";

import { useCallback, useEffect, useState } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import Link from "next/link";
import { PhoneIncoming, PhoneOutgoing, PhoneMissed, Phone, Play, Loader2, Search, Headphones, Settings, Clock, ClipboardCheck } from "lucide-react";
import { CallReviewPanel } from "@/components/telephony/call-review-panel";
import { cn } from "@/lib/utils";
import { api, errText, Panel, Pill, inputCls, useStableToast } from "@/components/growth/common";

interface CallRow {
  id: string;
  direction: "INBOUND" | "OUTBOUND" | "INTERNAL";
  status: "RINGING" | "ANSWERED" | "COMPLETED" | "MISSED";
  phone: string;
  extension: string | null;
  operator: string | null;
  lead: { id: string; name: string } | null;
  student: { id: string; name: string } | null;
  startedAt: string;
  duration: number | null;
  talkTime: number | null;
  hasRecording: boolean;
  qaScore: number | null;
}

interface Journal {
  stats: {
    total: number;
    inbound: number;
    outbound: number;
    missed: number;
    answerRate: number | null;
    avgTalk: number;
    operators: { name: string; calls: number; answered: number; talk: number }[];
  };
  total: number;
  pages: number;
  calls: CallRow[];
}

const TYPES = [
  { id: "all", label: "Hammasi" },
  { id: "inbound", label: "Kiruvchi" },
  { id: "outbound", label: "Chiquvchi" },
  { id: "missed", label: "Javobsiz" },
];
const PERIODS = [
  { id: "today", label: "Bugun" },
  { id: "week", label: "7 kun" },
  { id: "month", label: "30 kun" },
];

const mmss = (s: number | null | undefined) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "—");
const time = (iso: string) =>
  new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Qo‘ng‘iroqlar jurnali: statistika, operatorlar, yozuvlarni tinglash va qayta qo‘ng‘iroq. */
export function CallsJournal({ basePath, isOwner }: { basePath: "/owner" | "/call-center"; isOwner: boolean }) {
  const toast = useStableToast();
  const [type, setType] = usePersistentState("calls:type", "all");
  const [period, setPeriod] = usePersistentState("calls:period", "today");
  const [mine, setMine] = usePersistentState("calls:mine", false);
  const [q, setQ] = usePersistentState("calls:q", "");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Journal | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ type, period, page: String(page), ...(mine ? { mine: "1" } : {}), ...(q ? { q } : {}) });
    try {
      setData(await api<Journal>(`/api/v1/telephony/calls?${params}`));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [type, period, page, mine, q, toast]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    api<{ enabled: boolean }>("/api/v1/telephony/active")
      .then((s) => setEnabled(s.enabled))
      .catch(() => setEnabled(false));
  }, []);

  const s = data?.stats;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Qo‘ng‘iroqlar</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">IP-telefoniya (OnlinePBX) orqali barcha kiruvchi va chiquvchi qo‘ng‘iroqlar</p>
        </div>
        {isOwner && (
          <Link href="/owner/settings#telephony" className="text-sm text-[hsl(var(--primary))] inline-flex items-center gap-1 hover:underline">
            <Settings className="w-4 h-4" /> Sozlash
          </Link>
        )}
      </div>

      {enabled === false && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          IP-telefoniya hali ulanmagan.{" "}
          {isOwner ? "Sozlamalar → IP-telefoniya bo‘limida OnlinePBX domeni va API kalitini kiriting." : "Super adminga murojaat qiling."}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat label="Jami" value={s?.total ?? "—"} icon={<Phone className="w-4 h-4" />} />
        <Stat label="Kiruvchi" value={s?.inbound ?? "—"} icon={<PhoneIncoming className="w-4 h-4 text-emerald-500" />} />
        <Stat label="Chiquvchi" value={s?.outbound ?? "—"} icon={<PhoneOutgoing className="w-4 h-4 text-blue-500" />} />
        <Stat label="Javobsiz" value={s?.missed ?? "—"} icon={<PhoneMissed className="w-4 h-4 text-rose-500" />} />
        <Stat label="Javob berilgan" value={s ? `${s.answerRate ?? "—"}%` : "—"} icon={<Headphones className="w-4 h-4 text-violet-500" />} />
        <Stat label="O‘rtacha suhbat" value={s ? mmss(s.avgTalk) : "—"} icon={<Clock className="w-4 h-4 text-amber-500" />} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-6">
        <Panel title="Jurnal" icon={<Phone className="w-4 h-4 text-[hsl(var(--primary))]" />}>
          <div className="flex flex-wrap gap-2 mb-4">
            <Segmented items={TYPES} value={type} onChange={(v) => { setType(v); setPage(1); }} />
            <Segmented items={PERIODS} value={period} onChange={(v) => { setPeriod(v); setPage(1); }} />
            <label className="inline-flex items-center gap-2 text-sm px-2">
              <input type="checkbox" checked={mine} onChange={(e) => { setMine(e.target.checked); setPage(1); }} />
              Faqat meniki
            </label>
            <div className="relative ml-auto">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
              <input
                value={q}
                onChange={(e) => { setQ(e.target.value.replace(/[^\d+]/g, "")); setPage(1); }}
                placeholder="Raqam bo‘yicha"
                className={cn(inputCls, "pl-9 w-44")}
              />
            </div>
          </div>

          {!data ? (
            <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
          ) : data.calls.length === 0 ? (
            <p className="py-10 text-center text-sm text-[hsl(var(--muted-foreground))]">Bu davrda qo‘ng‘iroqlar yo‘q</p>
          ) : (
            <div className="divide-y divide-[hsl(var(--border))]">
              {data.calls.map((c) => (
                <div key={c.id} className="py-3">
                  <div className="flex items-center gap-3">
                    <DirectionIcon call={c} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {/* tel: — telefoniya ulangan bo‘lsa ATS orqali qayta qo‘ng‘iroq */}
                        <a href={`tel:${c.phone}`} className="font-mono font-semibold hover:underline">{c.phone}</a>
                        {c.lead && (
                          <Link href={`${basePath}/leads?lead=${c.lead.id}`} className="text-sm text-[hsl(var(--primary))] hover:underline truncate">
                            {c.lead.name}
                          </Link>
                        )}
                        {c.student && (
                          <Link href={`${basePath}/students/${c.student.id}`} className="text-sm text-[hsl(var(--primary))] hover:underline truncate">
                            {c.student.name}
                          </Link>
                        )}
                        <StatusPill call={c} />
                      </div>
                      <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
                        {time(c.startedAt)}
                        {c.operator ? ` · ${c.operator}` : c.extension ? ` · ichki ${c.extension}` : ""}
                        {c.talkTime ? ` · suhbat ${mmss(c.talkTime)}` : ""}
                      </p>
                    </div>
                    {c.qaScore !== null && (
                      <span title="Qo‘ng‘iroq sifati bahosi">
                        <Pill tone={c.qaScore >= 80 ? "green" : c.qaScore >= 50 ? "amber" : "red"}>{c.qaScore} ball</Pill>
                      </span>
                    )}
                    {c.hasRecording && (
                      <button
                        onClick={() => setPlaying(playing === c.id ? null : c.id)}
                        className="h-8 px-3 rounded-lg border border-[hsl(var(--border))] text-xs inline-flex items-center gap-1.5 hover:bg-[hsl(var(--muted))]"
                      >
                        <Play className="w-3.5 h-3.5" /> Yozuv
                      </button>
                    )}
                    {isOwner && c.hasRecording && c.operator && (
                      <button
                        onClick={() => {
                          setReviewing(reviewing === c.id ? null : c.id);
                          if (playing !== c.id) setPlaying(c.id);
                        }}
                        className="h-8 px-3 rounded-lg border border-[hsl(var(--border))] text-xs inline-flex items-center gap-1.5 hover:bg-[hsl(var(--muted))]"
                        title="Mezonlar bo‘yicha baholash (operator KPI’siga tushadi)"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" /> Baholash
                      </button>
                    )}
                  </div>
                  {playing === c.id && (
                    <audio
                      className="mt-2 w-full"
                      controls
                      autoPlay
                      src={`/api/v1/telephony/calls/${c.id}/recording`}
                      onError={() => toast.error("Yozuvni yuklab bo‘lmadi (ATS'da hali tayyor bo‘lmasligi mumkin)")}
                    />
                  )}
                  {reviewing === c.id && (
                    <CallReviewPanel
                      callId={c.id}
                      onSaved={() => {
                        setReviewing(null);
                        void load();
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          {data && data.pages > 1 && (
            <div className="flex justify-center gap-2 mt-4">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="h-8 px-3 rounded-lg border border-[hsl(var(--border))] text-sm disabled:opacity-40">
                Oldingi
              </button>
              <span className="text-sm self-center">{page} / {data.pages}</span>
              <button disabled={page >= data.pages} onClick={() => setPage(page + 1)} className="h-8 px-3 rounded-lg border border-[hsl(var(--border))] text-sm disabled:opacity-40">
                Keyingi
              </button>
            </div>
          )}
        </Panel>

        <Panel title="Operatorlar" icon={<Headphones className="w-4 h-4 text-violet-500" />}>
          {!s?.operators.length ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Ma’lumot yo‘q</p>
          ) : (
            <div className="space-y-3">
              {s.operators.map((o) => (
                <div key={o.name} className="flex items-center justify-between text-sm">
                  <span className="font-medium truncate">{o.name}</span>
                  <span className="text-[hsl(var(--muted-foreground))] whitespace-nowrap">
                    {o.answered}/{o.calls} · {mmss(o.talk)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: React.ReactNode; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-4">
      <div className="flex items-center gap-2 text-xs text-[hsl(var(--muted-foreground))]">{icon}{label}</div>
      <p className="text-2xl font-bold mt-1">{value}</p>
    </div>
  );
}

function Segmented({ items, value, onChange }: { items: { id: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-xl bg-[hsl(var(--muted))] p-1 scrollbar-none">
      {items.map((i) => (
        <button
          key={i.id}
          onClick={() => onChange(i.id)}
          className={cn(
            "shrink-0 px-2.5 sm:px-3 h-7 rounded-lg text-sm whitespace-nowrap",
            value === i.id ? "bg-[hsl(var(--card))] shadow-sm font-medium" : "text-[hsl(var(--muted-foreground))]"
          )}
        >
          {i.label}
        </button>
      ))}
    </div>
  );
}

function DirectionIcon({ call }: { call: CallRow }) {
  const missed = call.status === "MISSED";
  const Icon = missed ? PhoneMissed : call.direction === "INBOUND" ? PhoneIncoming : PhoneOutgoing;
  return (
    <div
      className={cn(
        "w-9 h-9 rounded-full flex items-center justify-center shrink-0",
        missed ? "bg-rose-500/10 text-rose-500" : call.direction === "INBOUND" ? "bg-emerald-500/10 text-emerald-600" : "bg-blue-500/10 text-blue-600"
      )}
    >
      <Icon className="w-4 h-4" />
    </div>
  );
}

function StatusPill({ call }: { call: CallRow }) {
  if (call.status === "MISSED") return <Pill tone="red">{call.direction === "INBOUND" ? "Javobsiz" : "Javob bermadi"}</Pill>;
  if (call.status === "RINGING") return <Pill tone="amber">Jiringlamoqda</Pill>;
  if (call.status === "ANSWERED") return <Pill tone="sky">Suhbatda</Pill>;
  return null;
}
