"use client";

import { useCallback, useEffect, useState } from "react";
import { LifeBuoy, Loader2, Plus, Send, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, ago, Panel, Pill, btnGhost, btnPrimary, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface Ticket {
  id: string;
  subject: string;
  status: "OPEN" | "ANSWERED" | "CLOSED";
  updatedAt: string;
  center?: { name: string; code: string } | null;
  last: { text: string; fromCreator: boolean; createdAt: string } | null;
}
interface Thread extends Ticket {
  messages: { id: string; text: string; fromCreator: boolean; author: string; createdAt: string }[];
}

const STATUS = { OPEN: ["Javob kutilmoqda", "amber"], ANSWERED: ["Javob berildi", "green"], CLOSED: ["Yopilgan", "muted"] } as const;

/**
 * Yordam so‘rovlari. mode="owner" — markaz platformaga yozadi; mode="creator" — platforma jamoasi barcha markazlarga javob beradi.
 */
export function SupportDesk({ mode }: { mode: "owner" | "creator" }) {
  const toast = useStableToast();
  const base = mode === "owner" ? "/api/v1/owner/support" : "/api/v1/creator/support";
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [active, setActive] = useState<Thread | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ subject: "", text: "" });
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setTickets((await api<{ tickets: Ticket[] }>(base)).tickets);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [base, toast]);
  const open = useCallback(
    async (id: string) => {
      try {
        setActive(await api<Thread>(`${base}/${id}`));
        setCreating(false);
      } catch (e) {
        toast.error(errText(e));
      }
    },
    [base, toast]
  );
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run(async () => {
      const r = await api<{ id: string }>(base, { method: "POST", json: draft });
      setDraft({ subject: "", text: "" });
      await open(r.id);
    }, "So‘rov yuborildi");
  const send = () =>
    active &&
    run(async () => {
      await api(`${base}/${active.id}`, { method: "POST", json: { text: reply } });
      setReply("");
      await open(active.id);
    }, "Xabar yuborildi");
  const setStatus = (status: "CLOSED" | "OPEN") =>
    active &&
    run(async () => {
      await api(`${base}/${active.id}`, { method: "PATCH", json: { status } });
      await open(active.id);
    }, status === "CLOSED" ? "So‘rov yopildi" : "So‘rov qayta ochildi");

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === "owner" ? "Yordam" : "Yordam so‘rovlari"}
        description={mode === "owner" ? "Platforma jamoasiga savol yoki muammo yozing — javob shu yerda va bildirishnomada keladi" : "Markazlardan kelgan savollar va muammolar"}
      >
        {mode === "owner" && (
          <button onClick={() => (setCreating(true), setActive(null))} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Yangi so‘rov
          </button>
        )}
      </PageHeader>
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-6">
        <Panel icon={<LifeBuoy className="w-4 h-4" />} title="So‘rovlar" className="h-fit">
          {!tickets ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : tickets.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">So‘rovlar yo‘q.</p>
          ) : (
            <div className="space-y-1">
              {tickets.map((t) => (
                <button
                  key={t.id}
                  onClick={() => open(t.id)}
                  className={cn("w-full text-left rounded-xl px-3 py-2 hover:bg-[hsl(var(--muted))]", active?.id === t.id && "bg-[hsl(var(--muted))]")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm truncate">{t.subject}</span>
                    <Pill tone={STATUS[t.status][1]}>{STATUS[t.status][0]}</Pill>
                  </div>
                  <p className="text-xs text-[hsl(var(--muted-foreground))] truncate">
                    {t.center ? `${t.center.name} · ` : ""}
                    {t.last?.text} · {ago(t.updatedAt)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </Panel>

        {creating ? (
          <Panel title="Yangi so‘rov" action={<button onClick={() => setCreating(false)} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]" aria-label="Yopish"><X className="w-4 h-4" /></button>}>
            <div className="space-y-3">
              <input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} placeholder="Mavzu: masalan, SMS yuborilmayapti" className={inputCls} />
              <textarea value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} rows={6} placeholder="Muammoni batafsil yozing" className={cn(inputCls, "h-auto py-2")} />
              <button onClick={create} disabled={busy} className={btnPrimary}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Yuborish
              </button>
            </div>
          </Panel>
        ) : active ? (
          <Panel
            title={active.subject}
            action={
              active.status === "CLOSED" ? (
                mode === "creator" && (
                  <button onClick={() => setStatus("OPEN")} className={btnGhost}>
                    Qayta ochish
                  </button>
                )
              ) : (
                <button onClick={() => setStatus("CLOSED")} className={btnGhost}>
                  Yopish
                </button>
              )
            }
          >
            {active.center && <p className="text-xs text-[hsl(var(--muted-foreground))] -mt-2 mb-3">{active.center.name} · kod {active.center.code}</p>}
            <div className="space-y-2 max-h-[55vh] overflow-y-auto mb-4">
              {active.messages.map((m) => {
                const mine = (mode === "creator") === m.fromCreator;
                return (
                  <div key={m.id} className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", mine ? "ml-auto bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]" : "bg-[hsl(var(--muted))]")}>
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    <p className={cn("text-[10px] mt-1", mine ? "opacity-80" : "text-[hsl(var(--muted-foreground))]")}>
                      {m.author} · {ago(m.createdAt)}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-2">
              <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} placeholder={active.status === "CLOSED" ? "Yozsangiz so‘rov qayta ochiladi" : "Xabar"} className={cn(inputCls, "h-auto py-2")} />
              <button onClick={send} disabled={busy || !reply.trim()} className={btnPrimary}>
                <Send className="w-4 h-4" />
              </button>
            </div>
          </Panel>
        ) : (
          <Panel>
            <p className="text-sm text-[hsl(var(--muted-foreground))]">So‘rovni tanlang{mode === "owner" ? " yoki yangisini yarating" : ""}.</p>
          </Panel>
        )}
      </div>
    </div>
  );
}
