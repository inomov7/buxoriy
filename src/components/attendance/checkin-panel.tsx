"use client";

import { useCallback, useEffect, useState } from "react";
import { QrCode, RefreshCw, X, Loader2 } from "lucide-react";
import { api, errText, useStableToast } from "@/components/growth/common";
import { APP_NOT_CONNECTED_TEXT, MOBILE_APP_CONNECTED } from "@/lib/app-status";

interface Session {
  lessonId: string;
  group: string;
  code: string;
  expiresAt: string;
  qr: string;
}

/**
 * Kod/QR orqali davomat: ustoz ekranga (proyektorga) kod chiqaradi, o‘quvchi ilovada kiritadi.
 * Kim belgilangani 4 soniyada yangilanadi.
 */
export function CheckinButton({ groupId }: { groupId: string }) {
  const toast = useStableToast();
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    // O‘quvchi kodni ilovada kiritadi — ilova ulanmaguncha kod bilan davomat ishlamaydi
    if (!MOBILE_APP_CONNECTED) return toast.error(APP_NOT_CONNECTED_TEXT);
    if (!groupId) return toast.error("Avval guruhni tanlang");
    setBusy(true);
    try {
      setSession(await api<Session>("/api/v1/teacher/checkin", { method: "POST", json: { groupId } }));
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        onClick={start}
        disabled={busy}
        className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold hover:bg-[hsl(var(--muted))] w-fit"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />} Kod bilan davomat
      </button>
      {session && <CheckinScreen session={session} onRenew={start} onClose={() => setSession(null)} />}
    </>
  );
}

function CheckinScreen({ session, onRenew, onClose }: { session: Session; onRenew: () => void; onClose: () => void }) {
  const [state, setState] = useState<{ members: number; expired: boolean; present: { name: string; status: string }[] } | null>(null);
  const [left, setLeft] = useState(0);

  const poll = useCallback(async () => {
    try {
      setState(await api(`/api/v1/teacher/checkin?lessonId=${session.lessonId}`));
    } catch {
      // keyingi so‘rovda
    }
  }, [session.lessonId]);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 4000);
    return () => clearInterval(t);
  }, [poll]);

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.round((new Date(session.expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [session.expiresAt]);

  return (
    <div className="fixed inset-0 z-[80] bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl rounded-3xl bg-[hsl(var(--card))] p-6 grid grid-cols-1 md:grid-cols-[1fr_260px] gap-6">
        <div className="text-center">
          <p className="text-sm text-[hsl(var(--muted-foreground))]">{session.group} — ilovada «Davomat kodi»ni kiriting</p>
          <p className="font-mono font-bold tracking-[0.3em] text-6xl md:text-7xl my-4">{session.code}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={session.qr} alt="Davomat kodi QR" className="w-48 h-48 mx-auto rounded-xl bg-white p-2" />
          <p className={`mt-3 text-sm ${left === 0 ? "text-rose-600" : "text-[hsl(var(--muted-foreground))]"}`}>
            {left === 0 ? "Kod muddati tugadi" : `Amal qiladi: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}
          </p>
          <button onClick={onRenew} className="mt-3 inline-flex items-center gap-2 text-sm text-[hsl(var(--primary))] hover:underline">
            <RefreshCw className="w-4 h-4" /> Yangi kod
          </button>
        </div>
        <div className="flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <p className="font-semibold">
              Keldi: {state?.present.length ?? 0} / {state?.members ?? "—"}
            </p>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]" aria-label="Yopish">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto max-h-80 space-y-1">
            {state?.present.map((p) => (
              <div key={p.name} className="flex items-center justify-between text-sm rounded-lg bg-[hsl(var(--muted))] px-2.5 py-1.5">
                <span className="truncate">{p.name}</span>
                <span className={`text-xs ${p.status === "LATE" ? "text-amber-600" : "text-emerald-600"}`}>{p.status === "LATE" ? "kechikdi" : "keldi"}</span>
              </div>
            ))}
            {state && state.present.length === 0 && <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali hech kim kiritmadi</p>}
          </div>
          <p className="text-[11px] text-[hsl(var(--muted-foreground))] mt-2">Kelmaganlarni oddiy davomat jadvalida belgilang.</p>
        </div>
      </div>
    </div>
  );
}
