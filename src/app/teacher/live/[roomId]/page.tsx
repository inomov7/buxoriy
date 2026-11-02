"use client";

import { use, useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ClassroomView } from "@/components/live/live-classroom";
import { useLiveStream } from "@/components/live/live-stream-context";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { LiveAttendanceModal } from "@/components/live/live-attendance-modal";
import {
  Copy,
  Check,
  Radio,
  Sparkles,
  ArrowLeft,
  Loader2,
  Video,
  Mic,
  ShieldCheck,
  Users,
  Monitor,
  PhoneOff,
  ExternalLink,
  ClipboardCheck,
} from "lucide-react";

export default function LiveRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const router = useRouter();
  const { roomId } = use(params);
  const decodedRoom = decodeURIComponent(roomId);

  const { streamState, startStream, endStream } = useLiveStream();
  const [copied, setCopied] = useState(false);
  const [studentCopied, setStudentCopied] = useState(false);
  const [tokenData, setTokenData] = useState<{ token: string; wsUrl: string } | null>(null);
  const [isLoadingToken, setIsLoadingToken] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const [isAttendanceOpen, setIsAttendanceOpen] = useState(false);
  const [error, setError] = useState<string>("");

  // Determine if stream is currently live in context for this room
  const isStreamActiveInContext = Boolean(
    streamState?.isLive &&
      (streamState.roomId === decodedRoom || streamState.roomId === roomId)
  );

  // Fetch LiveKit credentials on load
  useEffect(() => {
    let isMounted = true;
    async function fetchToken() {
      setIsLoadingToken(true);
      setError("");
      try {
        const res = await fetch(`/api/v1/livekit/token?room=${encodeURIComponent(decodedRoom)}`);
        const data = await res.json();
        if (!res.ok || !data.token) {
          throw new Error(data.error || "LiveKit serveriga ulanish uchun token olinmadi");
        }
        if (isMounted) {
          setTokenData({ token: data.token, wsUrl: data.wsUrl });

          // Also check if server already has room marked live, and auto-resume if context was empty
          if (!streamState?.isLive) {
            const statusRes = await fetch(`/api/v1/livekit/room-status?room=${encodeURIComponent(decodedRoom)}`);
            const statusData = await statusRes.json();
            if (statusData?.isLive) {
              await startStream(decodedRoom, statusData.roomName || decodedRoom, data.token, data.wsUrl);
            }
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setError(err.message || "Xatolik yuz berdi");
        }
      } finally {
        if (isMounted) {
          setIsLoadingToken(false);
        }
      }
    }

    fetchToken();
    return () => {
      isMounted = false;
    };
  }, [decodedRoom]);

  // Handle start stream
  const handleStartStream = async () => {
    if (!tokenData) return;
    setIsStarting(true);
    try {
      await startStream(decodedRoom, decodedRoom, tokenData.token, tokenData.wsUrl);
    } catch (err: any) {
      console.error("Start stream error:", err);
      setError(err.message || "Efirni boshlashda xatolik");
    } finally {
      setIsStarting(false);
    }
  };

  const [showEndModal, setShowEndModal] = useState(false);
  const [isEndingStream, setIsEndingStream] = useState(false);

  // Handle request to end stream (opens in-app modal instead of browser popup)
  const handleEndStream = useCallback(() => {
    setShowEndModal(true);
  }, []);

  const handleConfirmEnd = useCallback(async () => {
    setIsEndingStream(true);
    try {
      await endStream();
      router.push("/teacher/video-lessons");
    } catch (e) {
      console.error("Error ending stream:", e);
    } finally {
      setIsEndingStream(false);
      setShowEndModal(false);
    }
  }, [endStream, router]);

  // Mehmon havolasi: efir uchun maxsus kalit bilan (xona nomini bilgan begona kira olmaydi)
  const handleCopyStudentLink = async () => {
    try {
      const res = await fetch(`/api/v1/livekit/guest-link?room=${encodeURIComponent(decodedRoom)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.key) throw new Error(data.error || "Havola olinmadi");
      const url = `${window.location.origin}/student/live/${encodeURIComponent(decodedRoom)}?k=${encodeURIComponent(data.key)}`;
      await navigator.clipboard.writeText(url);
      setStudentCopied(true);
      setTimeout(() => setStudentCopied(false), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Havola olinmadi");
    }
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Top Banner Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-card border border-border shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/teacher/video-lessons")}
            className="w-10 h-10 rounded-xl bg-muted/60 hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
            title="Video darslar bo'limiga qaytish"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              {isStreamActiveInContext ? (
                <span className="flex h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
              ) : (
                <span className="flex h-2.5 w-2.5 rounded-full bg-amber-500" />
              )}
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                Dars Efir Xonasi: <span className="font-mono text-primary">{decodedRoom}</span>
              </h1>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isStreamActiveInContext ? (
                <span className="text-rose-500 font-semibold flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 animate-pulse" /> Efir jonli davom etmoqda • O&apos;quvchilar ulanishi mumkin
                </span>
              ) : (
                "O'qituvchi jonli efirni boshlagandan so'ng, o'quvchilar to'g'ridan-to'g'ri darsga qo'shiladi"
              )}
            </p>
          </div>
        </div>

        {/* Action buttons on top */}
        <div className="flex items-center gap-2">
          <button
            onClick={handleCopyStudentLink}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-xs font-bold text-neutral-800 dark:text-neutral-100 transition-all cursor-pointer shadow-xs"
            title="O'quvchilarga yuborish uchun havolani nusxalash"
          >
            {studentCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                <span className="text-emerald-600 dark:text-emerald-400">O&apos;quvchi havolasi olindi!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>O&apos;quvchilar uchun havola</span>
              </>
            )}
          </button>

          {isStreamActiveInContext && (
            <>
              <button
                onClick={() => setIsAttendanceOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
                title="Dars davomati va 5 ballik baholash"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Davomat & Baho (1-5★)</span>
              </button>

              <button
                onClick={handleEndStream}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>Efirni tugatish</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      {isLoadingToken ? (
        <div className="flex flex-col items-center justify-center min-h-[500px] p-8 rounded-3xl bg-card border border-border shadow-xl space-y-4">
          <div className="relative">
            <div className="w-16 h-16 rounded-full gradient-primary flex items-center justify-center animate-pulse">
              <Radio className="w-8 h-8 text-white" />
            </div>
            <Loader2 className="w-6 h-6 animate-spin text-primary absolute -bottom-1 -right-1" />
          </div>
          <div className="text-center space-y-1">
            <h3 className="text-lg font-bold text-foreground">
              LiveKit serveriga ulanish tekshirilmoqda...
            </h3>
            <p className="text-xs text-muted-foreground font-mono">
              Xona: {decodedRoom} • Video shlyuz tayyorlanmoqda
            </p>
          </div>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center min-h-[400px] p-8 rounded-3xl bg-destructive/10 border border-destructive/30 text-center space-y-4">
          <Radio className="w-12 h-12 text-destructive" />
          <div>
            <h3 className="text-base font-bold text-destructive">
              Efir xonasiga ulanishda xatolik
            </h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-md">{error}</p>
          </div>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold cursor-pointer"
          >
            Qayta urinish
          </button>
        </div>
      ) : isStreamActiveInContext ? (
        /* ACTIVE CLASSROOM VIEW (Inside persistent layout LiveKitRoom) */
        <div className="relative flex flex-col rounded-3xl overflow-hidden border border-border bg-black shadow-2xl h-[780px] w-full animate-fade-in">
          <ClassroomView
            roomName={decodedRoom}
            onLeave={handleEndStream}
            isTeacher={true}
          />
        </div>
      ) : (
        /* PRE-START SCREEN: Teacher has not started the live stream yet */
        <div className="flex flex-col items-center justify-center min-h-[540px] p-8 sm:p-12 rounded-3xl bg-card/80 backdrop-blur-xl border border-border shadow-2xl space-y-8 animate-fade-in relative overflow-hidden">
          {/* Ambient Glow */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

          {/* Central Pulsing Icon */}
          <div className="relative">
            <div className="w-24 h-24 rounded-3xl bg-gradient-to-tr from-rose-500 to-amber-500 flex items-center justify-center shadow-2xl shadow-rose-500/25 animate-bounce duration-1000">
              <Radio className="w-12 h-12 text-white" />
            </div>
            <span className="absolute -top-1 -right-1 flex h-6 w-6">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-6 w-6 bg-rose-500 items-center justify-center text-[10px] font-bold text-white">
                LIVE
              </span>
            </span>
          </div>

          {/* Headline & Description */}
          <div className="text-center max-w-lg space-y-2 relative z-10">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Jonli darsni boshlashga tayyormisiz?
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Siz efirni boshlashingiz bilan barcha kutish zalidagi o&apos;quvchilar avtomatik tarzda darsga qo&apos;shiladi.
              Ungacha esa ular xonaga kiritilmaydi.
            </p>
          </div>

          {/* Key Advantages Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-2xl relative z-10 text-left">
            <div className="p-3.5 rounded-2xl bg-muted/40 border border-border/80 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground">Uzluksiz Efir (PiP)</h4>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Boshqa sahifaga o&apos;tsangiz ham efir to&apos;xtamaydi
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-muted/40 border border-border/80 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground">Dual Rejim</h4>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Bir vaqtning o&apos;zida ham ekran, ham kamera
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-muted/40 border border-border/80 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground">Kutish Zali</h4>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  O&apos;quvchilar ruxsatsiz darsga kira olmaydi
                </p>
              </div>
            </div>
          </div>

          {/* Action: Big Start Stream Button */}
          <div className="flex flex-col sm:flex-row items-center gap-3 relative z-10 w-full max-w-md">
            <button
              onClick={handleStartStream}
              disabled={isStarting || !tokenData}
              className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-amber-600 hover:from-rose-700 hover:to-amber-700 text-white font-bold text-base shadow-xl shadow-rose-600/30 hover:shadow-rose-600/50 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
            >
              {isStarting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Efir ishga tushirilmoqda...</span>
                </>
              ) : (
                <>
                  <Radio className="w-5 h-5 animate-pulse" />
                  <span>Jonli Efirni Boshlash</span>
                </>
              )}
            </button>
          </div>

          <p className="text-[11px] text-muted-foreground/70 font-mono text-center">
            Xona identifikatori: {decodedRoom} • LiveKit Cloud
          </p>
        </div>
      )}

      {/* In-app End Stream Confirmation Modal (replaces native browser window.confirm) */}
      <ConfirmModal
        isOpen={showEndModal}
        onClose={() => setShowEndModal(false)}
        onConfirm={handleConfirmEnd}
        title="Jonli efirni yakunlash"
        description="Rostdan ham jonli efirni yakunlamoqchimisiz? Barcha o'quvchilar uchun jonli dars to'xtatiladi va xona yopiladi."
        confirmText="Ha, efirni tugatish"
        cancelText="Bekor qilish"
        variant="danger"
        isLoading={isEndingStream}
      />

      {/* Live Attendance & 5-point Grading Modal */}
      <LiveAttendanceModal
        isOpen={isAttendanceOpen}
        onClose={() => setIsAttendanceOpen(false)}
        roomName={decodedRoom}
      />
    </div>
  );
}
