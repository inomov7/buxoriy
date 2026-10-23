"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PhoneIncoming, PhoneCall, X, UserRound, GraduationCap } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, useStableToast } from "@/components/growth/common";
import { startCall } from "./softphone-store";

interface ActiveCall {
  id: string;
  phone: string;
  status: "RINGING" | "ANSWERED";
  startedAt: string;
  mine: boolean;
  lead: { id: string; name: string; status: string; course: string | null; note: string | null } | null;
  student: { id: string; name: string; isParent: boolean } | null;
}

interface ActiveState {
  enabled: boolean;
  canCall: boolean;
  calls: ActiveCall[];
}

/**
 * IP-telefoniya ko‘prigi (super admin va operator panellarida):
 * - sahifadagi har qanday `tel:` havolasi bosilganda ATS orqali qo‘ng‘iroq qiladi (avval xodim telefoni jiringlaydi);
 * - kiruvchi qo‘ng‘iroqda raqam egasi (lead / o‘quvchi / ota-ona) bilan oyna ko‘rsatadi.
 * Telefoniya ulanmagan bo‘lsa hech narsa qilmaydi — `tel:` havolalari odatdagidek ishlaydi.
 */
export function TelephonyBridge({ basePath }: { basePath: "/owner" | "/call-center" }) {
  const toast = useStableToast();
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<ActiveState | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const poll = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    try {
      setState(await api<ActiveState>("/api/v1/telephony/active"));
    } catch {
      // Tarmoq uzilishi — keyingi so‘rovda qayta urinadi
    }
  }, []);

  useEffect(() => {
    poll();
    // Ulangan bo‘lsa — 3 soniyada, aks holda daqiqada bir tekshiriladi (sozlamalarda ulanishi mumkin)
    const timer = setInterval(() => {
      if (stateRef.current?.enabled || Date.now() % 60_000 < 3_000) poll();
    }, 3_000);
    return () => clearInterval(timer);
  }, [poll]);

  // tel: havolalarini ATS orqali qo‘ng‘iroqqa aylantirish
  useEffect(() => {
    if (!state?.enabled || !state.canCall) return;
    const onClick = async (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const link = (e.target as HTMLElement | null)?.closest?.('a[href^="tel:"]') as HTMLAnchorElement | null;
      if (!link) return;
      e.preventDefault();
      const phone = decodeURIComponent(link.getAttribute("href")!.slice(4));
      try {
        // Brauzer softfoni ulangan bo‘lsa — ATS chaqiruvini o‘zi ko‘taradi; aks holda stol telefoni jiringlaydi
        await startCall(phone);
        toast.success(`Telefoningiz jiringlaydi — go‘shakni ko‘taring, ${phone} raqamiga ulanadi`);
      } catch (err) {
        toast.error(errText(err));
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [state?.enabled, state?.canCall, toast]);

  const openLead = (id: string) => {
    if (pathname === `${basePath}/leads`) window.dispatchEvent(new CustomEvent("crm:open-lead", { detail: id }));
    else router.push(`${basePath}/leads?lead=${id}`);
  };

  const visible = (state?.calls ?? []).filter((c) => !dismissed.has(c.id));
  if (!visible.length) return null;

  return (
    <div className="fixed bottom-24 right-4 z-[60] flex flex-col gap-3 w-[340px] max-w-[calc(100vw-2rem)]">
      {visible.map((c) => {
        const ringing = c.status === "RINGING";
        const who = c.student
          ? { icon: <GraduationCap className="w-4 h-4" />, title: c.student.isParent ? `${c.student.name} — ota-onasi` : c.student.name, sub: "O‘quvchi" }
          : c.lead
            ? { icon: <UserRound className="w-4 h-4" />, title: c.lead.name, sub: [c.lead.course, c.lead.status].filter(Boolean).join(" · ") }
            : null;
        return (
          <div
            key={c.id}
            className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-2xl p-4"
          >
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "w-11 h-11 rounded-full flex items-center justify-center text-white shrink-0",
                  ringing ? "bg-emerald-500 animate-pulse" : "bg-[hsl(var(--primary))]"
                )}
              >
                {ringing ? <PhoneIncoming className="w-5 h-5" /> : <PhoneCall className="w-5 h-5" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-[hsl(var(--muted-foreground))]">
                  {ringing ? "Kiruvchi qo‘ng‘iroq" : c.mine ? "Suhbat davom etmoqda" : "Boshqa xodim gaplashmoqda"}
                </p>
                <p className="font-mono font-semibold text-lg leading-tight">{c.phone}</p>
                {who ? (
                  <p className="mt-1 text-sm flex items-center gap-1.5 truncate">
                    {who.icon}
                    <span className="font-medium truncate">{who.title}</span>
                    {who.sub && <span className="text-[hsl(var(--muted-foreground))] truncate">· {who.sub}</span>}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">Yangi raqam</p>
                )}
                {c.lead?.note && <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))] line-clamp-2">{c.lead.note}</p>}
              </div>
              <button
                onClick={() => setDismissed((d) => new Set(d).add(c.id))}
                className="p-1 rounded-lg hover:bg-[hsl(var(--muted))]"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-3 flex gap-2">
              {c.lead && (
                <button
                  onClick={() => openLead(c.lead!.id)}
                  className="flex-1 h-9 rounded-xl bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-sm font-medium hover:opacity-90"
                >
                  Lead kartasi
                </button>
              )}
              {c.student && (
                <button
                  onClick={() => router.push(`${basePath}/students/${c.student!.id}`)}
                  className="flex-1 h-9 rounded-xl border border-[hsl(var(--border))] text-sm font-medium hover:bg-[hsl(var(--muted))]"
                >
                  O‘quvchi sahifasi
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
