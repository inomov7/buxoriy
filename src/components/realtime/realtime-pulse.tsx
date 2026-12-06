"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BellRing, MessageCircle, PhoneForwarded, X } from "lucide-react";

/**
 * Real vaqt kuzatuvchisi (panelning har bir sahifasida): bir necha soniyada bir marta yengil "puls" so‘raydi.
 *  - yangi lid → ekranda bosiladigan xabar, ovozli signal, (sahifa yashirin bo‘lsa) brauzer bildirishnomasi;
 *  - Direct xabar / qayta qo‘ng‘iroq vaqti → xabar;
 *  - `crm:pulse` hodisasi → ochiq sahifalar (Leadlar, Direct, Qayta aloqa) faqat o‘zgarganda yangilanadi.
 * Tejamkor: faol foydalanuvchi — 5 s, harakatsiz — 20 s, yashirin oyna — 30 s.
 */

export const PULSE_EVENT = "crm:pulse";

/** Faol oynada so‘rov oralig‘i (NEXT_PUBLIC_PULSE_SECONDS, standart 5 s). Bepul hostingda funksiya limitini tejash uchun oshiring. */
const ACTIVE_MS = Math.min(120, Math.max(3, Number(process.env.NEXT_PUBLIC_PULSE_SECONDS) || 5)) * 1000;

export interface PulseData {
  now: string;
  leads: { version: string; fresh: { id: string; name: string; phone: string; source: string; createdAt: string }[] };
  direct: { version: string; unread: number };
  notifications: { unread: number };
  callbacks: { version: string; due: number };
}

export interface PulseDetail {
  data: PulseData;
  leadsChanged: boolean;
  directChanged: boolean;
  callbacksChanged: boolean;
}

/** Sahifa ichida: puls o‘zgarish bildirganda chaqiriladi (+ zaxira sifatida har `fallbackMs` da). */
export function usePulse(onChange: (d: PulseDetail) => void, fallbackMs = 60_000) {
  const ref = useRef(onChange);
  useEffect(() => {
    ref.current = onChange;
  });
  useEffect(() => {
    const h = (e: Event) => ref.current((e as CustomEvent<PulseDetail>).detail);
    window.addEventListener(PULSE_EVENT, h);
    const t = setInterval(() => ref.current({ data: null as unknown as PulseData, leadsChanged: true, directChanged: true, callbacksChanged: true }), fallbackMs);
    return () => {
      window.removeEventListener(PULSE_EVENT, h);
      clearInterval(t);
    };
  }, [fallbackMs]);
}

const SOURCE: Record<string, string> = { INSTAGRAM: "Instagram", FACEBOOK: "Facebook", TIKTOK: "TikTok", TELEGRAM: "Telegram", PHONE: "Telefon", WEBSITE: "Sayt", ADVERTISEMENT: "Reklama", REFERRAL: "Tavsiya", OTHER: "Boshqa" };

interface Alert {
  id: string;
  kind: "lead" | "direct" | "callback";
  title: string;
  body: string;
  href: string;
}

let audioCtx: AudioContext | null = null;
function beep() {
  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    [880, 1320].forEach((freq, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.16 + 0.15);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.16);
      o.stop(ctx.currentTime + i * 0.16 + 0.16);
    });
  } catch {
    // ovoz ruxsati yo‘q — jim
  }
}

export function RealtimePulse({ basePath }: { basePath: "/owner" | "/call-center" }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const last = useRef<PulseData | null>(null);
  const since = useRef<string | null>(null);
  const activeAt = useRef(0);
  const hiddenCount = useRef(0);
  const baseTitle = useRef("");

  const push = useCallback((a: Alert) => {
    setAlerts((xs) => [a, ...xs.filter((x) => x.id !== a.id)].slice(0, 3));
    setTimeout(() => setAlerts((xs) => xs.filter((x) => x.id !== a.id)), 15_000);
  }, []);

  useEffect(() => {
    activeAt.current = Date.now();
    baseTitle.current = document.title.replace(/^\(\d+\)\s*/, "");
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const markActive = () => {
      activeAt.current = Date.now();
      // Brauzer bildirishnomasi ruxsati — foydalanuvchi harakati bilan bir marta so‘raladi
      if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        hiddenCount.current = 0;
        document.title = baseTitle.current;
        schedule(0);
      }
    };

    const notify = (title: string, body: string, href: string) => {
      if (document.visibilityState === "visible" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
      try {
        const n = new Notification(title, { body, tag: href });
        n.onclick = () => {
          window.focus();
          window.location.href = href;
        };
      } catch {
        // ba'zi telefon brauzerlarida faqat service worker orqali — o‘tkazib yuboramiz
      }
    };

    const tick = async () => {
      try {
        const res = await fetch(`/api/v1/realtime/pulse${since.current ? `?since=${encodeURIComponent(since.current)}` : ""}`, { cache: "no-store" });
        if (res.status === 401 || res.status === 403) {
          stopped = true;
          return;
        }
        if (!res.ok) return;
        const d = (await res.json()) as PulseData;
        const prev = last.current;
        last.current = d;
        since.current = d.now;
        if (!prev) {
          // Birinchi so‘rov — faqat boshlang‘ich holat (pastki menyu nishonlari uchun)
          window.dispatchEvent(new CustomEvent(PULSE_EVENT, { detail: { data: d, leadsChanged: false, directChanged: false, callbacksChanged: false } }));
          return;
        }
        const detail: PulseDetail = {
          data: d,
          leadsChanged: d.leads.version !== prev.leads.version,
          directChanged: d.direct.version !== prev.direct.version,
          callbacksChanged: d.callbacks.version !== prev.callbacks.version || d.callbacks.due !== prev.callbacks.due,
        };
        // Har doim yuboriladi (nishonlar yangilanadi); sahifalar o‘zgarish belgilariga qarab yuklaydi
        window.dispatchEvent(new CustomEvent(PULSE_EVENT, { detail }));

        let sound = false;
        for (const l of d.leads.fresh.slice().reverse()) {
          const href = `${basePath}/leads?lead=${l.id}`;
          const src = SOURCE[l.source] ?? l.source;
          push({ id: `lead:${l.id}`, kind: "lead", title: "Yangi lid", body: `${l.name} · ${src}`, href });
          notify(`🆕 Yangi lid · ${src}`, `${l.name} ${l.phone}`, href);
          sound = true;
          if (document.visibilityState !== "visible") hiddenCount.current++;
        }
        if (d.direct.unread > prev.direct.unread && detail.directChanged) {
          const href = `${basePath}/inbox`;
          push({ id: `direct:${d.direct.version}`, kind: "direct", title: "Direct xabar", body: `${d.direct.unread} ta o‘qilmagan suhbat`, href });
          notify("💬 Yangi Direct xabar", `${d.direct.unread} ta o‘qilmagan suhbat`, href);
          sound = true;
        }
        if (d.callbacks.due > prev.callbacks.due) {
          const href = basePath === "/call-center" ? "/call-center/callbacks" : "/owner/leads";
          push({ id: `cb:${d.callbacks.version}:${d.callbacks.due}`, kind: "callback", title: "Qayta qo‘ng‘iroq vaqti", body: `${d.callbacks.due} ta mijozga qo‘ng‘iroq qilish kerak`, href });
          notify("⏰ Qayta qo‘ng‘iroq vaqti", `${d.callbacks.due} ta mijoz`, href);
          sound = true;
        }
        if (sound) beep();
        if (hiddenCount.current) document.title = `(${hiddenCount.current}) ${baseTitle.current}`;
      } catch {
        // tarmoq uzildi — keyingi urinishda
      }
    };

    const schedule = (ms?: number) => {
      if (stopped) return;
      clearTimeout(timer);
      const delay = ms ?? (document.visibilityState !== "visible" ? Math.max(30_000, ACTIVE_MS * 3) : Date.now() - activeAt.current > 5 * 60_000 ? Math.max(20_000, ACTIVE_MS * 2) : ACTIVE_MS);
      timer = setTimeout(async () => {
        await tick();
        schedule();
      }, delay);
    };

    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive);
    document.addEventListener("visibilitychange", onVisible);
    schedule(0);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("pointerdown", markActive);
      window.removeEventListener("keydown", markActive);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [basePath, push]);

  if (!alerts.length) return null;
  return (
    <div className="fixed z-[60] top-3 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-sm space-y-2 pointer-events-none">
      {alerts.map((a) => {
        const Icon = a.kind === "lead" ? BellRing : a.kind === "direct" ? MessageCircle : PhoneForwarded;
        return (
          <div key={a.id} className="pointer-events-auto flex items-center gap-3 p-3 rounded-2xl shadow-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] animate-in fade-in slide-in-from-top-2">
            <div className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${a.kind === "lead" ? "bg-emerald-500/15 text-emerald-600" : a.kind === "direct" ? "bg-pink-500/15 text-pink-600" : "bg-amber-500/15 text-amber-600"}`}>
              <Icon className="w-5 h-5" />
            </div>
            <Link href={a.href} onClick={() => setAlerts((xs) => xs.filter((x) => x.id !== a.id))} className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[hsl(var(--foreground))]">{a.title}</p>
              <p className="text-sm truncate text-[hsl(var(--muted-foreground))]">{a.body}</p>
            </Link>
            <button type="button" aria-label="Yopish" onClick={() => setAlerts((xs) => xs.filter((x) => x.id !== a.id))} className="p-1 cursor-pointer text-[hsl(var(--muted-foreground))]">
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
