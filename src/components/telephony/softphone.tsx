"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { UA } from "jssip";
import type { RTCSession } from "jssip/lib/RTCSession";
import type { IncomingRTCSessionEvent, OutgoingRTCSessionEvent } from "jssip/lib/UA";
import type { DTMF_TRANSPORT } from "jssip/lib/Constants";
import {
  Phone,
  PhoneOff,
  PhoneIncoming,
  Mic,
  MicOff,
  Pause,
  Play,
  Grid3x3,
  ArrowRightLeft,
  Minimize2,
  Headset,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, useStableToast } from "@/components/growth/common";
import { PENDING_EVENT, selectedTrunk, setSelectedTrunk, softphoneChannel, startCall } from "./softphone-store";

interface SoftphoneConfig {
  enabled: boolean;
  extension?: string | null;
  reason?: string;
  sip?: { wsUrl: string; uri: string; user: string; password: string; domain: string };
  trunks?: { number: string; phone: string; description: string; online: boolean }[];
  defaultTrunk?: string | null;
}

type Reg = "off" | "connecting" | "registered" | "failed" | "other-tab";
type CallState = { session: RTCSession; direction: "incoming" | "outgoing"; number: string; name: string; phase: "ringing" | "connecting" | "active"; startedAt: number | null };

const ENABLED_KEY = "crm.telephony.softphone";
const ICE = [{ urls: "stun:stun.l.google.com:19302" }];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

/** Kiruvchi qo‘ng‘iroq ovozi (alohida fayl kerak emas). */
function makeRinger() {
  let ctx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const beep = () => {
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 440;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 1);
  };
  return {
    start() {
      if (timer) return;
      try {
        ctx = new AudioContext();
        beep();
        timer = setInterval(beep, 2000);
      } catch {
        // Ovoz qurilmasi yo‘q — faqat ekrandagi oyna
      }
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      ctx?.close().catch(() => undefined);
      ctx = null;
    },
  };
}

/** JsSIP sabablari → operatorga tushunarli matn. */
const CAUSES: Record<string, string> = {
  "User Denied Media Access": "Mikrofonga ruxsat berilmagan — brauzer manzil satridagi qulf belgisidan mikrofonni yoqing",
  "Connection Error": "ATS bilan aloqa uzildi — internetni tekshiring",
  "Request Timeout": "ATS javob bermadi",
  "Busy": "Abonent band",
  "Unavailable": "Abonent mavjud emas yoki tarmoqdan tashqarida",
  "Not Found": "Raqam topilmadi",
  "No Answer": "Javob berilmadi",
  "Authentication Error": "Login yoki parol noto‘g‘ri (ATS)",
  "Bad Media Description": "Ovoz ulanmadi (kodek mos kelmadi)",
};
const causeText = (cause: unknown) => CAUSES[String(cause)] ?? String(cause ?? "");

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

/**
 * Brauzer softfoni (WebRTC, OnlinePBX): operator naushnik bilan to‘g‘ridan-to‘g‘ri CRM’dan gaplashadi.
 * Faqat bitta oyna ATS’da ro‘yxatdan o‘tadi (Web Locks) — bir nechta varaq ochilsa ham qo‘ng‘iroq bitta joyda jiringlaydi.
 */
export function Softphone() {
  const toast = useStableToast();
  const [cfg, setCfg] = useState<SoftphoneConfig | null>(null);
  const [on, setOn] = useState(true);
  const [open, setOpen] = useState(false);
  const [reg, setReg] = useState<Reg>("off");
  const [regError, setRegError] = useState<string | null>(null);
  const [call, setCall] = useState<CallState | null>(null);
  const [number, setNumber] = useState("");
  const [trunk, setTrunk] = useState<string>("");
  const [muted, setMuted] = useState(false);
  const [held, setHeld] = useState(false);
  const [keypad, setKeypad] = useState(false);
  const [transferTo, setTransferTo] = useState<string | null>(null);
  const [dialing, setDialing] = useState(false);
  const [tick, setTick] = useState(0);
  const [micBlocked, setMicBlocked] = useState(false);

  const uaRef = useRef<UA | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const pendingRef = useRef(0);
  const ringer = useRef(makeRinger());
  const callRef = useRef<CallState | null>(null);
  useEffect(() => {
    callRef.current = call;
  }, [call]);

  // Sozlama va holatni yuklash
  useEffect(() => {
    try {
      setOn(localStorage.getItem(ENABLED_KEY) !== "0");
    } catch {
      // standart — yoqilgan
    }
    api<SoftphoneConfig>("/api/v1/telephony/softphone")
      .then((c) => {
        setCfg(c);
        setTrunk(selectedTrunk() ?? "");
      })
      .catch(() => setCfg({ enabled: false }));
  }, []);

  // Mikrofon ruxsati oldindan tekshiriladi (taqiqlangan bo‘lsa — ogohlantirish)
  useEffect(() => {
    let status: PermissionStatus | null = null;
    const update = () => setMicBlocked(status?.state === "denied");
    navigator.permissions
      ?.query({ name: "microphone" as PermissionName })
      .then((s) => {
        status = s;
        update();
        s.addEventListener("change", update);
      })
      .catch(() => undefined);
    return () => status?.removeEventListener("change", update);
  }, []);

  // ATS chaqiruvini kutish (shu yoki boshqa oynada "qo‘ng‘iroq qilish" bosildi)
  useEffect(() => {
    const mark = () => {
      pendingRef.current = Date.now();
    };
    window.addEventListener(PENDING_EVENT, mark);
    const onMsg = (e: MessageEvent) => e.data?.type === "pending" && mark();
    softphoneChannel?.addEventListener("message", onMsg);
    return () => {
      window.removeEventListener(PENDING_EVENT, mark);
      softphoneChannel?.removeEventListener("message", onMsg);
    };
  }, []);

  // Suhbat taymeri
  useEffect(() => {
    const started = call?.startedAt;
    if (call?.phase !== "active" || !started) return;
    const t = setInterval(() => setTick(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [call?.phase, call?.startedAt]);

  const attachAudio = useCallback((session: RTCSession) => {
    const pc = session.connection;
    if (!pc || !audioRef.current) return;
    const stream = new MediaStream();
    pc.getReceivers().forEach((r) => r.track && stream.addTrack(r.track));
    audioRef.current.srcObject = stream;
    audioRef.current.play().catch(() => undefined);
  }, []);

  const finish = useCallback((reason?: string) => {
    ringer.current.stop();
    setCall(null);
    setTick(0);
    setMuted(false);
    setHeld(false);
    setKeypad(false);
    setTransferTo(null);
    if (audioRef.current) audioRef.current.srcObject = null;
    if (reason) toast.info(reason);
  }, [toast]);

  const answer = useCallback(
    (session: RTCSession) => {
      ringer.current.stop();
      try {
        session.answer({ mediaConstraints: { audio: true, video: false }, pcConfig: { iceServers: ICE } });
        setCall((c) => (c && c.session === session ? { ...c, phase: "connecting" } : c));
      } catch (e) {
        toast.error(`Mikrofonga ruxsat bering: ${errText(e)}`);
      }
    },
    [toast]
  );

  const onSession = useCallback(
    (session: RTCSession, originator: "local" | "remote") => {
      if (callRef.current) {
        // Bitta vaqtda bitta suhbat — ikkinchisi "band" deb rad etiladi
        session.terminate({ status_code: 486, reason_phrase: "Busy Here" });
        return;
      }
      const remote = session.remote_identity;
      const num = remote?.uri?.user ?? "";
      const name = remote?.display_name ?? "";
      // ATS bizning "qo‘ng‘iroq qilish" so‘rovimiz bo‘yicha chaqiryapti — o‘zi ko‘tariladi
      const auto = originator === "remote" && Date.now() - pendingRef.current < 20_000;
      const state: CallState = {
        session,
        direction: auto || originator === "local" ? "outgoing" : "incoming",
        number: num,
        name,
        phase: auto ? "connecting" : "ringing",
        startedAt: null,
      };
      setCall(state);
      setOpen(true);

      session.on("peerconnection", (e) => {
        e.peerconnection.addEventListener("track", () => attachAudio(session));
      });
      session.on("accepted", () => {
        attachAudio(session);
        setCall((c) => (c && c.session === session ? { ...c, phase: "active", startedAt: Date.now() } : c));
      });
      session.on("confirmed", () => attachAudio(session));
      session.on("ended", () => finish());
      session.on("failed", (e) => {
        const cause = String(e.cause ?? "");
        finish(cause && !["Canceled", "Rejected", "Terminated"].includes(cause) ? `Qo‘ng‘iroq uzildi: ${causeText(cause)}` : undefined);
      });
      session.on("hold", () => setHeld(true));
      session.on("unhold", () => setHeld(false));

      if (auto) {
        pendingRef.current = 0;
        answer(session);
      } else if (originator === "remote") {
        ringer.current.start();
      }
    },
    [answer, attachAudio, finish]
  );

  // Ro‘yxatdan o‘tish — faqat bitta oyna (Web Locks), softfon yoqilgan va ATS ma'lumot bergan bo‘lsa
  useEffect(() => {
    const sip = cfg?.sip;
    if (!on || !sip) return;
    let release: (() => void) | null = null;
    let cancelled = false;

    const run = async () => {
      const JsSIP = (await import("jssip")).default;
      if (cancelled) return;
      setReg("connecting");
      setRegError(null);
      const ua = new JsSIP.UA({
        sockets: [new JsSIP.WebSocketInterface(sip.wsUrl)],
        uri: sip.uri,
        authorization_user: sip.user,
        password: sip.password,
        display_name: `CRM ${cfg?.extension ?? ""}`.trim(),
        register: true,
        session_timers: false,
        user_agent: "EduCRM Softphone",
      });
      ua.on("registered", () => setReg("registered"));
      ua.on("unregistered", () => setReg((r) => (r === "registered" ? "connecting" : r)));
      ua.on("registrationFailed", (e) => {
        setReg("failed");
        setRegError(causeText(e.cause) || "Ro‘yxatdan o‘tib bo‘lmadi");
      });
      ua.on("disconnected", () => setReg((r) => (r === "registered" ? "connecting" : r === "connecting" ? "failed" : r)));
      ua.on("newRTCSession", (e: IncomingRTCSessionEvent | OutgoingRTCSessionEvent) =>
        onSession(e.session, e.originator === "remote" ? "remote" : "local")
      );
      uaRef.current = ua;
      ua.start();
    };

    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (locks) {
      setReg("other-tab");
      locks
        .request("crm-softphone", () => {
          if (cancelled) return;
          run();
          return new Promise<void>((resolve) => {
            release = resolve;
          });
        })
        .catch(() => undefined);
    } else {
      run();
    }

    return () => {
      cancelled = true;
      const ua = uaRef.current;
      uaRef.current = null;
      ua?.stop();
      release?.();
      setReg("off");
    };
  }, [cfg, on, onSession]);

  // Sahifa yopilayotganda ATS’dan chiqish
  useEffect(() => {
    const bye = () => uaRef.current?.stop();
    window.addEventListener("beforeunload", bye);
    return () => window.removeEventListener("beforeunload", bye);
  }, []);

  const toggleOn = () => {
    const next = !on;
    setOn(next);
    try {
      localStorage.setItem(ENABLED_KEY, next ? "1" : "0");
    } catch {
      // faqat shu sahifa uchun
    }
  };

  const dial = async () => {
    const phone = number.trim();
    if (!phone) return;
    setDialing(true);
    try {
      await startCall(phone);
      toast.success(reg === "registered" ? "Ulanmoqda…" : "Telefoningiz jiringlaydi — go‘shakni ko‘taring");
      setNumber("");
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setDialing(false);
    }
  };

  if (!cfg?.enabled || !cfg.extension) return null;

  const trunks = cfg.trunks ?? [];
  const elapsed = call?.phase === "active" ? tick : 0;
  const dot =
    reg === "registered" ? "bg-emerald-500" : reg === "connecting" ? "bg-amber-400 animate-pulse" : reg === "failed" ? "bg-rose-500" : "bg-slate-400";
  const statusText = !cfg.sip
    ? cfg.reason ?? "Brauzer ulanishi mavjud emas"
    : !on
      ? "O‘chirilgan — qo‘ng‘iroqlar stol telefoniga"
      : reg === "registered"
        ? "Tayyor — brauzerda gaplashasiz"
        : reg === "connecting"
          ? "ATS’ga ulanmoqda…"
          : reg === "other-tab"
            ? "Boshqa oynada faol"
            : reg === "failed"
              ? `Ulanib bo‘lmadi${regError ? `: ${regError}` : ""}`
              : "O‘chiq";

  return (
    <>
      <audio ref={audioRef} autoPlay />
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className={cn(
            "fixed bottom-4 right-4 z-[61] w-14 h-14 rounded-full shadow-xl flex items-center justify-center text-white",
            call ? "bg-emerald-500 animate-pulse" : "bg-[hsl(var(--primary))]"
          )}
          aria-label="Telefon"
        >
          <Headset className="w-6 h-6" />
          <span className={cn("absolute top-1 right-1 w-3 h-3 rounded-full border-2 border-white", dot)} />
        </button>
      ) : (
        <div className="fixed bottom-4 right-4 z-[61] w-[320px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-2xl">
          <div className="flex items-center gap-2 px-4 pt-3 pb-2 border-b border-[hsl(var(--border))]">
            <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", dot)} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">Telefon · ichki {cfg.extension}</p>
              <p className="text-xs text-[hsl(var(--muted-foreground))] truncate" title={statusText}>{statusText}</p>
            </div>
            {cfg.sip && (
              <button
                onClick={toggleOn}
                disabled={!!call}
                className={cn("relative w-9 h-5 rounded-full transition-colors shrink-0", on ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600")}
                title={on ? "Brauzerda gaplashish yoqilgan" : "Brauzerda gaplashish o‘chirilgan"}
                aria-label="Brauzerda gaplashish"
              >
                <span className={cn("absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all", on ? "left-[18px]" : "left-0.5")} />
              </button>
            )}
            <button onClick={() => setOpen(false)} className="p-1 rounded-lg hover:bg-[hsl(var(--muted))]" aria-label="Yig‘ish">
              <Minimize2 className="w-4 h-4" />
            </button>
          </div>

          {call ? (
            <div className="p-4">
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                {call.phase === "ringing"
                  ? "Kiruvchi qo‘ng‘iroq"
                  : call.phase === "connecting"
                    ? "Ulanmoqda…"
                    : held
                      ? "Kutishda"
                      : `Suhbat · ${fmt(elapsed)}`}
              </p>
              <p className="font-mono text-xl font-semibold">{call.number || "—"}</p>
              {call.name && call.name !== call.number && <p className="text-sm truncate">{call.name}</p>}

              {call.phase === "ringing" ? (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button onClick={() => answer(call.session)} className="h-11 rounded-xl bg-emerald-500 text-white font-medium inline-flex items-center justify-center gap-2">
                    <PhoneIncoming className="w-4 h-4" /> Javob berish
                  </button>
                  <button
                    onClick={() => call.session.terminate({ status_code: 486, reason_phrase: "Busy Here" })}
                    className="h-11 rounded-xl bg-rose-500 text-white font-medium inline-flex items-center justify-center gap-2"
                  >
                    <PhoneOff className="w-4 h-4" /> Rad etish
                  </button>
                </div>
              ) : (
                <>
                  <div className="mt-4 grid grid-cols-4 gap-2">
                    <CtlButton
                      active={muted}
                      onClick={() => {
                        if (muted) call.session.unmute({ audio: true });
                        else call.session.mute({ audio: true });
                        setMuted(!muted);
                      }}
                      label={muted ? "Ovoz yoq" : "Ovozsiz"}
                    >
                      {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </CtlButton>
                    <CtlButton active={held} onClick={() => (held ? call.session.unhold() : call.session.hold())} label={held ? "Davom" : "Kutish"}>
                      {held ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    </CtlButton>
                    <CtlButton active={keypad} onClick={() => setKeypad(!keypad)} label="Tugmalar">
                      <Grid3x3 className="w-4 h-4" />
                    </CtlButton>
                    <CtlButton active={transferTo !== null} onClick={() => setTransferTo(transferTo === null ? "" : null)} label="O‘tkazish">
                      <ArrowRightLeft className="w-4 h-4" />
                    </CtlButton>
                  </div>
                  {keypad && (
                    <div className="mt-3 grid grid-cols-3 gap-1.5">
                      {KEYS.map((k) => (
                        <button key={k} onClick={() => call.session.sendDTMF(k, { transportType: "RFC2833" as DTMF_TRANSPORT })} className="h-9 rounded-lg bg-[hsl(var(--muted))] font-mono font-semibold hover:opacity-80">
                          {k}
                        </button>
                      ))}
                    </div>
                  )}
                  {transferTo !== null && (
                    <form
                      className="mt-3 flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const target = transferTo.replace(/\D/g, "");
                        if (!target || !cfg.sip) return;
                        call.session.refer(`sip:${target}@${cfg.sip.domain}`);
                        toast.success(`${target} raqamiga o‘tkazildi`);
                      }}
                    >
                      <input
                        value={transferTo}
                        onChange={(e) => setTransferTo(e.target.value)}
                        placeholder="Ichki raqam (masalan, 102)"
                        className="flex-1 h-9 px-3 rounded-lg border border-[hsl(var(--border))] bg-transparent text-sm"
                        autoFocus
                      />
                      <button className="h-9 px-3 rounded-lg bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] text-sm">O‘tkazish</button>
                    </form>
                  )}
                  <button
                    onClick={() => call.session.terminate()}
                    className="mt-4 w-full h-11 rounded-xl bg-rose-500 text-white font-medium inline-flex items-center justify-center gap-2"
                  >
                    <PhoneOff className="w-4 h-4" /> Tugatish
                  </button>
                </>
              )}
            </div>
          ) : (
            <form
              className="p-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                dial();
              }}
            >
              {trunks.length > 0 && (
                <div>
                  <label className="text-xs font-medium">Qaysi raqamdan qo‘ng‘iroq qilinadi</label>
                  <select
                    value={trunk}
                    onChange={(e) => {
                      setTrunk(e.target.value);
                      setSelectedTrunk(e.target.value || null);
                    }}
                    className="mt-1 w-full h-9 px-2 rounded-lg border border-[hsl(var(--border))] bg-transparent text-sm"
                  >
                    <option value="">
                      Markaz standarti
                      {cfg.defaultTrunk ? ` (${trunks.find((t) => t.number === cfg.defaultTrunk)?.phone ?? cfg.defaultTrunk})` : ""}
                    </option>
                    {trunks.map((t) => (
                      <option key={t.number} value={t.number} disabled={!t.online}>
                        {t.phone || t.number}
                        {t.description && t.description !== t.phone ? ` · ${t.description}` : ""}
                        {t.online ? "" : " (ulanmagan)"}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  value={number}
                  onChange={(e) => setNumber(e.target.value.replace(/[^\d+ ()-]/g, ""))}
                  placeholder="+998 90 123 45 67"
                  className="flex-1 h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-transparent font-mono"
                />
                <button
                  type="submit"
                  disabled={dialing || !number.trim()}
                  className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center disabled:opacity-50"
                  aria-label="Qo‘ng‘iroq qilish"
                >
                  {dialing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Phone className="w-4 h-4" />}
                </button>
              </div>
              {micBlocked && on && cfg.sip && (
                <p className="text-xs rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 p-2">
                  Mikrofonga ruxsat berilmagan — brauzer manzil satridagi qulf belgisidan mikrofonni yoqing.
                </p>
              )}
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                CRM’dagi istalgan telefon raqamini bosish ham qo‘ng‘iroq qiladi.
                {on && cfg.sip ? " Naushnik va mikrofonni ulang." : ""}
              </p>
            </form>
          )}
        </div>
      )}
    </>
  );
}

function CtlButton({ active, onClick, label, children }: { active: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "h-14 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px]",
        active ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]" : "bg-[hsl(var(--muted))]"
      )}
    >
      {children}
      {label}
    </button>
  );
}
