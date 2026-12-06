"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePersistentState } from "@/lib/use-persistent-state";
import Link from "next/link";
import { ArrowLeft, Camera, Loader2, MessageCircle, Paperclip, Search, Send, UserPlus } from "lucide-react";
import { ago, api, btnGhost, btnPrimary, errText, inputCls, Pill, useStableToast } from "@/components/growth/common";
import { cn } from "@/lib/utils";
import { usePulse } from "@/components/realtime/realtime-pulse";

interface Conv {
  id: string;
  platform: "instagram" | "messenger";
  name: string | null;
  username: string | null;
  lastText: string | null;
  lastMessageAt: string;
  unread: number;
  lead: { id: string; name: string; phone: string; status: string } | null;
  assignedTo: { id: string; name: string } | null;
}
interface Thread {
  conversation: { id: string; platform: string; name: string | null; username: string | null; assignedToId: string | null; window: "open" | "human_agent" | "closed" };
  lead: { id: string; name: string; phone: string; status: string; quality: string } | null;
  staff: { id: string; name: string }[];
  messages: { id: string; direction: "in" | "out"; text: string | null; attachments: { type: string; url: string | null }[]; sentBy: string | null; createdAt: string }[];
}

const FILTERS = [
  ["all", "Hammasi"],
  ["unread", "O‘qilmagan"],
  ["mine", "Meniki"],
  ["nolead", "Lidsiz"],
] as const;

const who = (c: { name: string | null; username: string | null; platform: string }) =>
  c.name ?? (c.username ? `@${c.username}` : c.platform === "instagram" ? "Instagram mijoz" : "Messenger mijoz");

function PlatformIcon({ platform, className }: { platform: string; className?: string }) {
  return platform === "instagram" ? <Camera className={cn("text-pink-500", className)} /> : <MessageCircle className={cn("text-blue-500", className)} />;
}

/** Instagram Direct va Messenger xabarlari: suhbatlar ro‘yxati, yozishma, javob, lid yaratish. */
export function MetaInbox({ apiBase, basePath }: { apiBase: string; basePath: string }) {
  const toast = useStableToast();
  const [filter, setFilter] = usePersistentState<(typeof FILTERS)[number][0]>("inbox:filter", "all");
  const [q, setQ] = usePersistentState("inbox:q", "");
  const [list, setList] = useState<{ messagingEnabled: boolean; unreadTotal: number; conversations: Conv[] } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [leadForm, setLeadForm] = useState<{ phone: string; name: string } | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const loadList = useCallback(async () => {
    try {
      setList(await api(`${apiBase}?filter=${filter}&q=${encodeURIComponent(q)}`));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [apiBase, filter, q, toast]);

  const loadThread = useCallback(
    async (id: string) => {
      try {
        setThread(await api<Thread>(`${apiBase}/${id}`));
      } catch (e) {
        toast.error(errText(e));
      }
    },
    [apiBase, toast]
  );

  useEffect(() => {
    const t = setTimeout(loadList, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadList, q]);
  // Real vaqt: yangi xabar kelsa ro‘yxat va ochiq suhbat darhol yangilanadi
  usePulse((d) => {
    if (!d.directChanged) return;
    void loadList();
    if (openId) void loadThread(openId);
  }, 30_000);

  useEffect(() => {
    if (!openId) return;
    const t = setTimeout(() => loadThread(openId), 0);
    const i = setInterval(() => document.visibilityState === "visible" && loadThread(openId), 15_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [openId, loadThread]);

  const lastId = thread?.messages.at(-1)?.id;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lastId]);

  const open = (id: string) => {
    setThread(null);
    setLeadForm(null);
    setText("");
    setOpenId(id);
  };

  const send = async () => {
    if (!openId || !text.trim()) return;
    setSending(true);
    try {
      await api(`${apiBase}/${openId}`, { method: "POST", json: { text } });
      setText("");
      await Promise.all([loadThread(openId), loadList()]);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSending(false);
    }
  };

  const patch = async (json: Record<string, unknown>, ok: string) => {
    if (!openId) return;
    try {
      await api(`${apiBase}/${openId}`, { method: "PATCH", json });
      toast.success(ok);
      setLeadForm(null);
      await Promise.all([loadThread(openId), loadList()]);
    } catch (e) {
      toast.error(errText(e));
    }
  };

  if (!list) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--muted-foreground))]" />
      </div>
    );
  }

  const c = thread?.conversation;
  return (
    <div className="space-y-3">
      {!list.messagingEnabled && (
        <div className="p-4 rounded-2xl border border-amber-300/60 bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 text-sm">
          Direct xabarlari hali ulanmagan. Super admin «Integratsiyalar» sahifasida sahifa uchun <b>«Direct xabarlarini yoqish»</b> ni bossin.
        </div>
      )}
      <div className="grid md:grid-cols-[340px,1fr] gap-3 h-[calc(100dvh-230px)] lg:h-[calc(100vh-220px)] min-h-[420px]">
        {/* Suhbatlar */}
        <div className={cn("rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] flex flex-col min-h-0", openId && "hidden md:flex")}>
          <div className="p-3 space-y-2 border-b border-[hsl(var(--border))]">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-[hsl(var(--muted-foreground))]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism, @username yoki matn" className={`${inputCls} pl-9`} />
            </div>
            <div className="flex gap-1 flex-wrap">
              {FILTERS.map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={cn("px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer", filter === k ? "bg-[hsl(var(--primary))] text-white" : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]")}
                >
                  {label}
                  {k === "unread" && list.unreadTotal ? ` (${list.unreadTotal})` : ""}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {list.conversations.length === 0 && <p className="p-6 text-center text-sm text-[hsl(var(--muted-foreground))]">Suhbat yo‘q</p>}
            {list.conversations.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => open(x.id)}
                className={cn("w-full text-left p-3 border-b border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))]/60 cursor-pointer flex gap-2.5", openId === x.id && "bg-[hsl(var(--muted))]")}
              >
                <PlatformIcon platform={x.platform} className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn("truncate text-sm", x.unread ? "font-bold" : "font-semibold")}>{who(x)}</span>
                    <span className="text-[10px] text-[hsl(var(--muted-foreground))] shrink-0">{ago(x.lastMessageAt)}</span>
                  </div>
                  <p className={cn("text-xs truncate", x.unread ? "text-[hsl(var(--foreground))]" : "text-[hsl(var(--muted-foreground))]")}>{x.lastText ?? "—"}</p>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    {x.unread > 0 && <Pill tone="red">{x.unread}</Pill>}
                    {x.lead ? <Pill tone="green">Lid</Pill> : <Pill tone="amber">Lidsiz</Pill>}
                    {x.assignedTo && <span className="text-[10px] text-[hsl(var(--muted-foreground))]">{x.assignedTo.name}</span>}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Yozishma */}
        <div className={cn("rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] flex flex-col min-h-0", !openId && "hidden md:flex")}>
          {!openId ? (
            <div className="flex-1 flex items-center justify-center text-sm text-[hsl(var(--muted-foreground))]">Suhbatni tanlang</div>
          ) : !thread || !c ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : (
            <>
              <div className="p-3 border-b border-[hsl(var(--border))] flex flex-wrap items-center gap-2">
                <button type="button" className="md:hidden p-1 cursor-pointer" onClick={() => setOpenId(null)} aria-label="Orqaga">
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <PlatformIcon platform={c.platform} className="w-5 h-5" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold truncate">{who(c)}</p>
                  {c.username && c.name && <p className="text-xs text-[hsl(var(--muted-foreground))]">@{c.username}</p>}
                </div>
                {thread.lead ? (
                  <Link href={`${basePath}/leads?lead=${thread.lead.id}`} className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 underline">
                    {thread.lead.name} · {thread.lead.phone}
                  </Link>
                ) : (
                  <button type="button" className={btnGhost} onClick={() => setLeadForm({ phone: "", name: c.name ?? "" })}>
                    <UserPlus className="w-4 h-4" /> Lid yaratish
                  </button>
                )}
                <select
                  value={c.assignedToId ?? ""}
                  onChange={(e) => patch({ action: "assign", userId: e.target.value || null }, "Mas’ul belgilandi")}
                  className="h-9 px-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs"
                  title="Mas’ul xodim"
                >
                  <option value="">Mas’ul yo‘q</option>
                  {thread.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              {leadForm && (
                <div className="p-3 border-b border-[hsl(var(--border))] flex flex-wrap gap-2 items-end bg-[hsl(var(--muted))]/40">
                  <label className="space-y-1">
                    <span className="text-xs font-semibold">Telefon</span>
                    <input value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} placeholder="+998 90 123 45 67" className={`${inputCls} w-44`} />
                  </label>
                  <label className="space-y-1 flex-1 min-w-[140px]">
                    <span className="text-xs font-semibold">Ism</span>
                    <input value={leadForm.name} onChange={(e) => setLeadForm({ ...leadForm, name: e.target.value })} className={inputCls} />
                  </label>
                  <button type="button" className={btnPrimary} disabled={leadForm.phone.replace(/\D/g, "").length < 9} onClick={() => patch({ action: "lead", ...leadForm }, "Lid bog‘landi")}>
                    Saqlash
                  </button>
                  <button type="button" className={btnGhost} onClick={() => setLeadForm(null)}>
                    Bekor
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {thread.messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.direction === "out" ? "justify-end" : "justify-start")}>
                    <div
                      className={cn(
                        "max-w-[78%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words",
                        m.direction === "out" ? "bg-[hsl(var(--primary))] text-white rounded-br-md" : "bg-[hsl(var(--muted))] text-[hsl(var(--foreground))] rounded-bl-md"
                      )}
                    >
                      {m.text}
                      {m.attachments.map((a, i) =>
                        a.url && a.type === "image" ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={i} src={a.url} alt="" className="mt-1 rounded-lg max-h-60" referrerPolicy="no-referrer" />
                        ) : (
                          <a key={i} href={a.url ?? undefined} target="_blank" rel="noreferrer noopener" className="mt-1 flex items-center gap-1 underline text-xs">
                            <Paperclip className="w-3 h-3" /> {a.type}
                          </a>
                        )
                      )}
                      <div className={cn("text-[10px] mt-1", m.direction === "out" ? "text-white/70" : "text-[hsl(var(--muted-foreground))]")}>
                        {m.sentBy ? `${m.sentBy} · ` : ""}
                        {new Date(m.createdAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={bottom} />
              </div>

              {c.window !== "open" && (
                <p className="px-3 py-2 text-xs text-amber-700 dark:text-amber-400 border-t border-[hsl(var(--border))]">
                  {c.window === "human_agent"
                    ? "Mijozning oxirgi xabaridan 24 soat o‘tgan — javob faqat ilovada «Human Agent» ruxsati bo‘lsa ketadi."
                    : "Mijoz 7 kundan beri yozmagan — Meta javob yuborishga ruxsat bermaydi. Telefon orqali bog‘laning."}
                </p>
              )}
              <div className="p-3 border-t border-[hsl(var(--border))] flex gap-2">
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  rows={2}
                  maxLength={1900}
                  disabled={c.window === "closed"}
                  placeholder="Javob yozing… (Enter — yuborish, Shift+Enter — yangi qator)"
                  className={`${inputCls} h-auto py-2 resize-none`}
                />
                <button type="button" className={`${btnPrimary} self-end`} disabled={sending || !text.trim() || c.window === "closed"} onClick={() => void send()}>
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
