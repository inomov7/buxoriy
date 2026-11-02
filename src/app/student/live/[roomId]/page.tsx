"use client";

import { use, useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LiveClassroom } from "@/components/live/live-classroom";
import {
  ArrowLeft,
  Radio,
  Sparkles,
  User,
  ShieldCheck,
  Clock,
  RefreshCw,
  GraduationCap,
  Wifi,
  CheckCircle2,
  AlertCircle,
  Video,
} from "lucide-react";

interface RoomStatusData {
  isLive: boolean;
  room: string;
  roomName?: string;
  teacherName?: string;
  courseName?: string;
  startedAt?: string | null;
  endedAt?: string | null;
}

export default function StudentLivePage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { roomId } = use(params);

  const studentName = searchParams.get("name") || searchParams.get("student") || "Alisher Karimov";
  const decodedRoom = decodeURIComponent(roomId);

  // States
  const [roomStatus, setRoomStatus] = useState<RoomStatusData | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [wasEverLive, setWasEverLive] = useState(false);
  const [streamEnded, setStreamEnded] = useState(false);
  const [pollCount, setPollCount] = useState(0);

  // Fetch current room status from DB
  const checkRoomStatus = useCallback(async (showIndicator = false) => {
    if (showIndicator) setIsRefreshing(true);
    try {
      const res = await fetch(
        `/api/v1/livekit/room-status?room=${encodeURIComponent(decodedRoom)}`
      );
      const data: RoomStatusData = await res.json();
      setRoomStatus(data);

      if (data.isLive) {
        setWasEverLive(true);
        setStreamEnded(false);
      } else if (wasEverLive && !data.isLive) {
        // Was live before, but now stopped
        setStreamEnded(true);
      }
    } catch (e) {
      console.error("Check room status error:", e);
    } finally {
      setIsLoadingStatus(false);
      if (showIndicator) setIsRefreshing(false);
    }
  }, [decodedRoom, wasEverLive]);

  // Initial fetch and automatic polling every 2.5 seconds
  useEffect(() => {
    checkRoomStatus();

    const interval = setInterval(() => {
      checkRoomStatus();
      setPollCount((prev) => prev + 1);
    }, 2500);

    return () => clearInterval(interval);
  }, [checkRoomStatus]);

  const isLive = Boolean(roomStatus?.isLive);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col p-3 md:p-6 max-w-7xl mx-auto space-y-4">
      {/* Student Top Navigation Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-card border border-border shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                router.push("/student");
              }
            }}
            className="w-10 h-10 rounded-xl bg-muted/60 hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
            title="Orqaga qaytish"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              {isLive ? (
                <span className="flex h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
              ) : (
                <span className="flex h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" />
              )}
              <h1 className="text-lg md:text-xl font-bold tracking-tight text-foreground">
                Jonli Dars Xonasi: <span className="font-mono text-primary">{decodedRoom}</span>
              </h1>
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
              <User className="w-3.5 h-3.5 text-primary" />
              O&apos;quvchi: <span className="font-medium text-foreground">{studentName}</span>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 text-[10px] font-semibold">
                <ShieldCheck className="w-3 h-3" /> Tizimga ulangan
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isLive ? (
            <div className="px-3.5 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs font-bold flex items-center gap-2 shadow-sm animate-pulse">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              Jonli efir davom etmoqda
            </div>
          ) : (
            <div className="px-3.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-semibold flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 animate-spin" style={{ animationDuration: "4s" }} />
              Ustoz efiri kutilmoqda
            </div>
          )}
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 w-full">
        {isLoadingStatus ? (
          /* Initial Loading State */
          <div className="flex flex-col items-center justify-center min-h-[500px] p-8 rounded-3xl bg-card border border-border shadow-xl space-y-4 animate-fade-in">
            <div className="relative">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center animate-pulse">
                <Wifi className="w-8 h-8 text-primary" />
              </div>
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-lg font-bold text-foreground">
                Dars holati tekshirilmoqda...
              </h3>
              <p className="text-xs text-muted-foreground font-mono">
                Xona: {decodedRoom} • O&apos;qituvchi holati tekshirilmoqda
              </p>
            </div>
          </div>
        ) : streamEnded ? (
          /* Stream Ended State */
          <div className="flex flex-col items-center justify-center min-h-[500px] p-8 sm:p-12 rounded-3xl bg-card border border-border shadow-2xl space-y-6 text-center animate-fade-in">
            <div className="w-20 h-20 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center shadow-lg border border-emerald-500/20">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div className="max-w-md space-y-2">
              <h2 className="text-2xl font-bold text-foreground">
                Jonli dars yakunlandi
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Ushbu jonli efir o&apos;qituvchi tomonidan muvaffaqiyatli yakunlandi.
                Darsda faol ishtirok etganingiz uchun tashakkur!
              </p>
            </div>
            <button
              onClick={() => {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  router.push("/student");
                }
              }}
              className="px-6 py-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold shadow-lg hover:opacity-90 transition-opacity cursor-pointer"
            >
              Orqaga qaytish
            </button>
          </div>
        ) : !isLive ? (
          /* KUTISH ZALI — WAITING ROOM SCREEN */
          <div className="flex flex-col items-center justify-center min-h-[560px] p-8 sm:p-12 rounded-3xl bg-card/90 backdrop-blur-xl border border-border shadow-2xl space-y-8 animate-fade-in relative overflow-hidden">
            {/* Ambient Backlight */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

            {/* Radar Pulsing Live Indicator */}
            <div className="relative flex items-center justify-center">
              {/* Outer wave rings */}
              <div className="absolute w-36 h-36 rounded-full border border-amber-500/30 animate-ping duration-1000 opacity-60" />
              <div className="absolute w-28 h-28 rounded-full border border-amber-500/40 animate-pulse duration-700" />

              {/* Central Core Icon */}
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 flex items-center justify-center shadow-xl shadow-amber-500/25 relative z-10">
                <Radio className="w-10 h-10 text-white animate-pulse" />
              </div>
            </div>

            {/* Title & Status */}
            <div className="text-center max-w-lg space-y-2 relative z-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-bold uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                Kutish Zali
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                Ustoz hali jonli efirni boshlamadi
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Ustoz efirni boshlashi bilan siz <span className="font-semibold text-foreground">avtomatik ravishda</span> jonli efirga kiritilasiz.
                Iltimos, ushbu sahifani yopmasdan kuting...
              </p>
            </div>

            {/* Lesson Details Card */}
            <div className="w-full max-w-md rounded-2xl bg-muted/40 border border-border/80 p-4 space-y-3 relative z-10">
              <div className="flex items-center justify-between text-xs pb-2 border-b border-border/60">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-primary" />
                  Dars / Fan:
                </span>
                <span className="font-bold text-foreground">
                  {roomStatus?.roomName || roomStatus?.courseName || decodedRoom}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs pb-2 border-b border-border/60">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <User className="w-4 h-4 text-emerald-500" />
                  O&apos;qituvchi:
                </span>
                <span className="font-semibold text-foreground">
                  {roomStatus?.teacherName || "Tayyorlanmoqda..."}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-500" />
                  Holat:
                </span>
                <span className="font-semibold text-amber-500 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  Efir boshlanishi kutilmoqda
                </span>
              </div>
            </div>

            {/* Auto-polling indicator & Manual refresh */}
            <div className="flex flex-col sm:flex-row items-center gap-3 relative z-10">
              <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-muted/60 text-[11px] text-muted-foreground font-mono">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Avto-tekshiruv faol • {pollCount} marta yangilandi
              </div>

              <button
                onClick={() => checkRoomStatus(true)}
                disabled={isRefreshing}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-border hover:bg-muted text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
                <span>Hozir tekshirish</span>
              </button>
            </div>
          </div>
        ) : (
          /* ACTIVE CLASSROOM — TEACHER HAS STARTED */
          <div className="animate-fade-in">
            <LiveClassroom
              roomName={decodedRoom}
              userName={studentName}
              guestKey={searchParams.get("k") ?? undefined}
              isTeacher={false}
              onLeave={() => {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  router.push("/student");
                }
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
