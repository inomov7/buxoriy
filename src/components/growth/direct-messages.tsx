"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageSquareText, Send, Loader2, ArrowLeft, Check, CheckCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, ago, Avatar } from "./common";

interface Thread {
  id: string;
  studentId: string;
  studentName: string;
  last: string;
  lastFromStudent: boolean;
  lastMessageAt: string;
  unread: number;
}

interface Message {
  id: string;
  content: string;
  fromStudent: boolean;
  read: boolean;
  createdAt: string;
}

interface ThreadDetail {
  id: string;
  studentId: string;
  studentName: string;
  canReply: boolean;
  messages: Message[];
}

/**
 * O'quvchi ↔ ustoz shaxsiy yozishmalari.
 * Ustoz javob beradi; direktor barcha yozishmalarni nazorat uchun ko'radi.
 */
export function DirectMessages({ studentHref, ownerView = false }: { studentHref: string; ownerView?: boolean }) {
  const toast = useStableToast();
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadThreads = useCallback(async () => {
    try {
      setThreads(await api<Thread[]>("/api/v1/staff/direct"));
    } catch (e) {
      toast.error(errText(e));
      setThreads([]);
    }
  }, [toast]);

  const loadDetail = useCallback(async (id: string) => {
    try {
      setDetail(await api<ThreadDetail>(`/api/v1/staff/direct/${id}`));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    loadThreads();
    const t = setInterval(loadThreads, 20_000);
    return () => clearInterval(t);
  }, [loadThreads]);

  useEffect(() => {
    if (!activeId) return;
    loadDetail(activeId).then(loadThreads);
    const t = setInterval(() => loadDetail(activeId), 10_000);
    return () => clearInterval(t);
  }, [activeId, loadDetail, loadThreads]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [detail?.messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !text.trim()) return;
    setSending(true);
    try {
      const m = await api<Message>(`/api/v1/staff/direct/${detail.id}`, { method: "POST", json: { content: text } });
      setDetail({ ...detail, messages: [...detail.messages, m] });
      setText("");
      loadThreads();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shaxsiy xabarlar"
        description={
          ownerView
            ? "O'quvchilar va ustozlar o'rtasidagi shaxsiy yozishmalar (nazorat)"
            : "O'quvchilar ilovadan sizga to'g'ridan-to'g'ri yozadi"
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-4 h-[calc(100vh-220px)] min-h-[480px]">
        <div
          className={cn(
            "rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-y-auto",
            activeId && "hidden md:block"
          )}
        >
          {threads === null ? (
            <div className="flex justify-center py-10">
              <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--muted-foreground))]" />
            </div>
          ) : threads.length === 0 ? (
            <EmptyState
              icon={<MessageSquareText className="w-8 h-8 text-[hsl(var(--muted-foreground))]" />}
              title="Xabarlar yo'q"
              description="O'quvchi ilovada «Ustozga yozish» orqali yozsa, shu yerda ko'rinadi."
            />
          ) : (
            <ul>
              {threads.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => setActiveId(t.id)}
                    className={cn(
                      "w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer border-b border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))]/50",
                      activeId === t.id && "bg-violet-50 dark:bg-violet-950/30"
                    )}
                  >
                    <Avatar name={t.studentName} size={40} />
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-sm text-[hsl(var(--foreground))] truncate">{t.studentName}</span>
                        <span className="text-[11px] text-[hsl(var(--muted-foreground))] whitespace-nowrap">{ago(t.lastMessageAt)}</span>
                      </div>
                      <div className="flex justify-between gap-2 mt-0.5">
                        <span className="text-xs text-[hsl(var(--muted-foreground))] truncate">
                          {!t.lastFromStudent && "Siz: "}
                          {t.last}
                        </span>
                        {t.unread > 0 && (
                          <span className="min-w-5 h-5 px-1.5 rounded-full bg-violet-500 text-white text-[11px] font-bold inline-flex items-center justify-center">
                            {t.unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div
          className={cn(
            "rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] flex flex-col overflow-hidden",
            !activeId && "hidden md:flex"
          )}
        >
          {!detail || detail.id !== activeId ? (
            <div className="flex-1 flex items-center justify-center text-sm text-[hsl(var(--muted-foreground))]">
              {activeId ? <Loader2 className="w-6 h-6 animate-spin" /> : "Suhbatni tanlang"}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 px-4 py-3 border-b border-[hsl(var(--border))]">
                <button onClick={() => setActiveId(null)} className="md:hidden cursor-pointer" aria-label="Orqaga">
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <Avatar name={detail.studentName} size={36} />
                <Link href={`${studentHref}/${detail.studentId}`} className="font-semibold text-[hsl(var(--foreground))] hover:underline">
                  {detail.studentName}
                </Link>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2 bg-[hsl(var(--muted))]/30">
                {detail.messages.map((m) => (
                  <div key={m.id} className={cn("flex", m.fromStudent ? "justify-start" : "justify-end")}>
                    <div
                      className={cn(
                        "max-w-[75%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap break-words",
                        m.fromStudent
                          ? "bg-[hsl(var(--card))] border border-[hsl(var(--border))] text-[hsl(var(--foreground))] rounded-bl-md"
                          : "bg-violet-500 text-white rounded-br-md"
                      )}
                    >
                      {m.content}
                      <div
                        className={cn(
                          "flex items-center justify-end gap-1 text-[10px] mt-0.5",
                          m.fromStudent ? "text-[hsl(var(--muted-foreground))]" : "text-white/75"
                        )}
                      >
                        {new Date(m.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
                        {!m.fromStudent && (m.read ? <CheckCheck className="w-3 h-3" /> : <Check className="w-3 h-3" />)}
                      </div>
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>
              {detail.canReply ? (
                <form onSubmit={send} className="flex items-end gap-2 p-3 border-t border-[hsl(var(--border))]">
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                    rows={1}
                    placeholder="Javob yozing..."
                    className="flex-1 resize-none max-h-32 min-h-10 px-3 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !text.trim()}
                    className="w-10 h-10 rounded-xl bg-violet-500 text-white inline-flex items-center justify-center disabled:opacity-50 cursor-pointer"
                    aria-label="Yuborish"
                  >
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </button>
                </form>
              ) : (
                <div className="p-3 text-xs text-center text-[hsl(var(--muted-foreground))] border-t border-[hsl(var(--border))]">
                  Faqat guruh ustozi javob bera oladi — bu yerda faqat ko&apos;rish mumkin.
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
