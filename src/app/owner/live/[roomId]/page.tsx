"use client";

import { use, useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { LiveClassroom } from "@/components/live/live-classroom";
import {
  ArrowLeft,
  Radio,
  Sparkles,
  ShieldCheck,
  Clock,
  RefreshCw,
  GraduationCap,
  User,
  Users,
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

export default function OwnerLivePage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const router = useRouter();
  const { roomId } = use(params);
  const decodedRoom = decodeURIComponent(roomId);

  const [roomStatus, setRoomStatus] = useState<RoomStatusData | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [adminName, setAdminName] = useState("👑 Admin: Abdulloh Karimov");

  // Fetch admin name from session
  useEffect(() => {
    fetch("/api/v1/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data?.user?.firstName) {
          setAdminName(`👑 Admin: ${data.user.firstName} ${data.user.lastName}`);
        }
      })
      .catch(() => {});
  }, []);

  // Poll room status
  const checkRoomStatus = useCallback(async (showIndicator = false) => {
    if (showIndicator) setIsRefreshing(true);
    try {
      const res = await fetch(
        `/api/v1/livekit/room-status?room=${encodeURIComponent(decodedRoom)}`
      );
      const data: RoomStatusData = await res.json();
      setRoomStatus(data);
    } catch (e) {
      console.error("Owner room status error:", e);
    } finally {
      setIsLoadingStatus(false);
      if (showIndicator) setIsRefreshing(false);
    }
  }, [decodedRoom]);

  useEffect(() => {
    checkRoomStatus();
    const interval = setInterval(() => {
      checkRoomStatus();
    }, 3000);
    return () => clearInterval(interval);
  }, [checkRoomStatus]);

  const isLive = roomStatus?.isLive ?? false;

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Top Banner Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-card border border-border shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/owner/groups")}
            className="w-10 h-10 rounded-xl bg-muted/60 hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
            title="Guruhlar ro'yxatiga qaytish"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className={`flex h-2.5 w-2.5 rounded-full ${isLive ? "bg-rose-500 animate-pulse" : "bg-amber-500"}`} />
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                Jonli Efir Nazorati: <span className="font-mono text-primary">{decodedRoom}</span>
              </h1>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isLive ? (
                <span className="text-rose-500 font-semibold flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 animate-pulse" /> Efir jonli davom etmoqda • Direktor monitoringi faol
                </span>
              ) : (
                "O'qituvchi efirni boshlashi kutilmoqda..."
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-bold flex items-center gap-1.5 shadow-xs">
            <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>Markaz Ma&apos;muriyati (Admin)</span>
          </span>
        </div>
      </div>

      {/* Main Content Area */}
      {isLoadingStatus ? (
        <div className="flex flex-col items-center justify-center min-h-[500px] p-8 rounded-3xl bg-card border border-border shadow-xl space-y-4">
          <div className="w-16 h-16 rounded-full gradient-primary flex items-center justify-center animate-pulse">
            <Radio className="w-8 h-8 text-white" />
          </div>
          <div className="text-center space-y-1">
            <h3 className="text-lg font-bold text-foreground">
              Xona holati tekshirilmoqda...
            </h3>
            <p className="text-xs text-muted-foreground font-mono">
              Xona: {decodedRoom} • Admin ulanishi tayyorlanmoqda
            </p>
          </div>
        </div>
      ) : !isLive ? (
        /* KUTISH ZALI */
        <div className="flex flex-col items-center justify-center min-h-[540px] p-8 sm:p-12 rounded-3xl bg-card/80 backdrop-blur-xl border border-border shadow-2xl space-y-6 animate-fade-in relative overflow-hidden">
          <div className="w-20 h-20 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500">
            <Radio className="w-10 h-10 animate-pulse" />
          </div>

          <div className="text-center max-w-md space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold text-foreground">
              Ushbu guruhda hozir efir ketmayapti
            </h2>
            <p className="text-xs text-muted-foreground">
              O&apos;qituvchi <span className="font-semibold text-foreground">{decodedRoom}</span> xonasi uchun darsni boshlashi bilan siz to&apos;g&apos;ridan-to&apos;g&apos;ri jonli efirga kiritilasiz.
            </p>
          </div>

          <div className="w-full max-w-sm rounded-2xl bg-muted/40 border border-border p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Xona:</span>
              <span className="font-bold">{decodedRoom}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">O&apos;qituvchi:</span>
              <span className="font-semibold">{roomStatus?.teacherName || "Tayyorlanmoqda"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Holati:</span>
              <span className="text-amber-500 font-semibold flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Kutilmoqda
              </span>
            </div>
          </div>

          <button
            onClick={() => checkRoomStatus(true)}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border hover:bg-muted text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            <span>Qayta tekshirish</span>
          </button>
        </div>
      ) : (
        /* ACTIVE CLASSROOM — ADMIN OBSERVING */
        <div className="animate-fade-in">
          <LiveClassroom
            roomName={decodedRoom}
            userName={adminName}
            isTeacher={false}
            onLeave={() => router.push("/owner/groups")}
          />
        </div>
      )}
    </div>
  );
}
