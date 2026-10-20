"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useConnectionQualityIndicator,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/components-react";
import "@livekit/components-styles";
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  MediaDeviceFailure,
  Track,
  type Room,
} from "livekit-client";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  Maximize2,
  PhoneOff,
  Users,
  WifiOff,
  Wifi,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  X,
} from "lucide-react";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { LIVE_ROOM_OPTIONS, encodeLiveMessage } from "./live-config";

export interface StreamState {
  roomId: string;
  roomName: string;
  isLive: boolean;
  startedAt: string;
}

export interface MediaPrefs {
  mic: boolean;
  camera: boolean;
}

interface LiveStreamContextType {
  streamState: StreamState | null;
  startStream: (roomId: string, roomName: string, token: string, wsUrl: string) => Promise<void>;
  endStream: () => Promise<void>;
  /** Ustoz mikrofon/kamerani o'zgartirganda chaqiriladi — qayta ulanishda shu holat tiklanadi */
  rememberMedia: (prefs: MediaPrefs) => void;
  isCurrentPageActiveRoom: boolean;
}

const LiveStreamContext = createContext<LiveStreamContextType>({
  streamState: null,
  startStream: async () => {},
  endStream: async () => {},
  rememberMedia: () => {},
  isCurrentPageActiveRoom: false,
});

export const useLiveStream = () => useContext(LiveStreamContext);

const STORAGE_KEY = "teacher_active_stream";
const HEARTBEAT_MS = 30_000;

interface SavedStream extends StreamState {
  media?: MediaPrefs;
}

interface RetryState {
  attempt: number;
  /** Takroriy ulanish to'xtatildi (masalan, efir boshqa oynada ochildi) */
  fatal?: string;
}

async function fetchLivekitToken(roomId: string): Promise<{ token: string; wsUrl: string }> {
  const res = await fetch(`/api/v1/livekit/token?room=${encodeURIComponent(roomId)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.token) throw new Error(data.error || "Token olinmadi");
  return { token: data.token, wsUrl: data.wsUrl };
}

function saveStream(value: SavedStream | null) {
  try {
    if (value) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // brauzer xotirasi yopiq bo'lsa ham efir ishlayveradi
  }
}

export function LiveStreamProvider({ children }: { children: React.ReactNode }) {
  const [streamState, setStreamState] = useState<StreamState | null>(null);
  const [conn, setConn] = useState<{ token: string; wsUrl: string } | null>(null);
  const [media, setMedia] = useState<MediaPrefs>({ mic: false, camera: false });
  const [retry, setRetry] = useState<RetryState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  const roomRef = useRef<Room | null>(null);
  const streamRef = useRef<StreamState | null>(null);
  const mediaRef = useRef<MediaPrefs>(media);
  const endingRef = useRef(false);
  const attemptRef = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    streamRef.current = streamState;
  }, [streamState]);

  // Sahifa yangilansa — efirni yangi token bilan tiklaymiz (eski token saqlanmaydi)
  useEffect(() => {
    let saved: SavedStream | null = null;
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      saved = raw ? JSON.parse(raw) : null;
    } catch {
      saved = null;
    }
    if (!saved?.isLive || !saved.roomId) return;
    const restore = saved;
    (async () => {
      try {
        const status = await fetch(`/api/v1/livekit/room-status?room=${encodeURIComponent(restore.roomId)}`).then((r) =>
          r.json()
        );
        if (!status?.isLive) {
          saveStream(null);
          return;
        }
        const fresh = await fetchLivekitToken(restore.roomId);
        const prefs = restore.media ?? { mic: false, camera: false };
        mediaRef.current = prefs;
        setMedia(prefs);
        setConn(fresh);
        setStreamState({
          roomId: restore.roomId,
          roomName: restore.roomName,
          isLive: true,
          startedAt: status.startedAt || restore.startedAt,
        });
      } catch {
        // tarmoq bo'lmasa — ustoz sahifadan qayta boshlaydi
      }
    })();
  }, []);

  const clearRetryTimer = () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
  };

  /** Yangi token olib, xonaga qayta ulanish (LiveKitRoom token o'zgarganda o'zi ulanadi). */
  const fetchFreshConn = useCallback(async () => {
    const current = streamRef.current;
    if (!current || endingRef.current) return true;
    const fresh = await fetchLivekitToken(current.roomId);
    if (streamRef.current && !endingRef.current) setConn(fresh);
    return true;
  }, []);

  const scheduleReconnect = useCallback(() => {
    const plan = () => {
      clearRetryTimer();
      attemptRef.current += 1;
      const attempt = attemptRef.current;
      setRetry({ attempt });
      // 1s, 2s, 4s, 8s ... eng ko'pi 15s — efir yopilmaguncha urinishda davom etadi
      const delay = Math.min(1000 * 2 ** (attempt - 1), 15_000);
      retryTimer.current = setTimeout(() => {
        if (!streamRef.current || endingRef.current) return;
        if (typeof navigator !== "undefined" && !navigator.onLine) return plan();
        fetchFreshConn().catch(plan);
      }, delay);
    };
    plan();
  }, [fetchFreshConn]);

  const reconnectNow = useCallback(() => {
    clearRetryTimer();
    fetchFreshConn().catch(scheduleReconnect);
  }, [fetchFreshConn, scheduleReconnect]);

  // Internet qaytishi bilan kutmasdan ulanamiz
  useEffect(() => {
    const onOnline = () => {
      if (attemptRef.current > 0 && streamRef.current) reconnectNow();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [reconnectNow]);

  useEffect(() => () => clearRetryTimer(), []);

  const handleDisconnected = useCallback(
    (reason?: DisconnectReason) => {
      if (endingRef.current || !streamRef.current) return;
      // Komponent o'chirilganda yoki ustoz o'zi chiqqanda
      if (reason === DisconnectReason.CLIENT_INITIATED) return;
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        clearRetryTimer();
        setRetry({
          attempt: 0,
          fatal: "Efir boshqa oyna yoki qurilmada ochildi. Bu oynadagi ulanish to'xtatildi.",
        });
        return;
      }
      scheduleReconnect();
    },
    [scheduleReconnect]
  );

  const handleConnected = useCallback(() => {
    if (attemptRef.current > 0) setNotice("Aloqa tiklandi — efir davom etmoqda");
    attemptRef.current = 0;
    clearRetryTimer();
    setRetry(null);
  }, []);

  const handleDeviceFailure = useCallback((failure?: MediaDeviceFailure) => {
    setDeviceError(
      failure === MediaDeviceFailure.PermissionDenied
        ? "Brauzer kamera yoki mikrofonga ruxsat bermadi. Manzil satridagi qulf belgisidan ruxsat bering."
        : failure === MediaDeviceFailure.NotFound
          ? "Kamera yoki mikrofon topilmadi. Qurilma ulanganini tekshiring."
          : failure === MediaDeviceFailure.DeviceInUse
            ? "Kamera yoki mikrofon boshqa dasturda band (Zoom, Telegram va h.k.). Uni yopib qayta urining."
            : "Kamera yoki mikrofonni yoqib bo'lmadi."
    );
  }, []);

  const rememberMedia = useCallback((prefs: MediaPrefs) => {
    mediaRef.current = prefs;
    setMedia(prefs);
    const current = streamRef.current;
    if (current) saveStream({ ...current, media: prefs });
  }, []);

  const startStream = useCallback(async (roomId: string, roomName: string, token: string, wsUrl: string) => {
    let startedAt = new Date().toISOString();
    try {
      // Efir allaqachon davom etayotgan bo'lsa server uni qayta boshlamaydi (resumed)
      const res = await fetch("/api/v1/livekit/room-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: roomId, action: "start", groupName: roomName }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.startedAt) startedAt = data.startedAt;
    } catch (err) {
      console.error("Start room backend error:", err);
    }

    const next: StreamState = { roomId, roomName, isLive: true, startedAt };
    endingRef.current = false;
    attemptRef.current = 0;
    setRetry(null);
    setConn({ token, wsUrl });
    setStreamState(next);
    saveStream({ ...next, media: mediaRef.current });
  }, []);

  const endStream = useCallback(async () => {
    const current = streamRef.current;
    endingRef.current = true;
    clearRetryTimer();
    if (current?.roomId) {
      // O'quvchilar ilovasi darhol "Dars yakunlandi" deb ko'rsatsin
      try {
        await roomRef.current?.localParticipant.publishData(encodeLiveMessage({ type: "LESSON_ENDED" }), {
          reliable: true,
        });
      } catch {
        // xona allaqachon uzilgan bo'lishi mumkin
      }
      try {
        await fetch("/api/v1/livekit/room-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room: current.roomId, action: "end" }),
        });
      } catch (err) {
        console.error("End room backend error:", err);
      }
    }
    attemptRef.current = 0;
    setRetry(null);
    setStreamState(null);
    setConn(null);
    const reset = { mic: false, camera: false };
    mediaRef.current = reset;
    setMedia(reset);
    saveStream(null);
  }, []);

  const isLive = Boolean(streamState?.isLive);

  // "Efir tirik" signali — server ustozi uzilib qolgan efirlarni avtomatik yopadi
  useEffect(() => {
    if (!isLive || !streamState) return;
    const roomId = streamState.roomId;
    const beat = () =>
      fetch("/api/v1/livekit/room-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: roomId, action: "heartbeat" }),
      }).catch(() => {});
    beat();
    const id = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [isLive, streamState]);

  // Efir paytida tabni tasodifan yopishdan himoya
  useEffect(() => {
    if (!isLive) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isLive]);

  // Efir paytida kompyuter ekrani o'chib, uxlab qolmasin
  useEffect(() => {
    if (!isLive || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request("screen");
        if (cancelled) lock.release().catch(() => {});
      } catch {
        // batareya tejash rejimida rad etilishi mumkin
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
    };
    acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, [isLive]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const activeRoomPath = streamState ? `/teacher/live/${encodeURIComponent(streamState.roomId)}` : "";
  const isCurrentPageActiveRoom = Boolean(
    streamState &&
      (pathname === activeRoomPath ||
        pathname === `/teacher/live/${streamState.roomId}` ||
        decodeURIComponent(pathname) === `/teacher/live/${streamState.roomId}`)
  );

  const showFloatingPiP = isLive && !isCurrentPageActiveRoom;

  return (
    <LiveStreamContext.Provider value={{ streamState, startStream, endStream, rememberMedia, isCurrentPageActiveRoom }}>
      {isLive && streamState && conn ? (
        <LiveKitRoom
          token={conn.token}
          serverUrl={conn.wsUrl}
          connect={true}
          // Qayta ulanganda ustozning mikrofon/kamera holati avtomatik tiklanadi
          audio={media.mic}
          video={media.camera}
          options={LIVE_ROOM_OPTIONS}
          onConnected={handleConnected}
          onDisconnected={handleDisconnected}
          onMediaDeviceFailure={handleDeviceFailure}
          // LiveKit mavzusi faqat efir oynasiga (ClassroomView) qo'llanadi — butun sahifa matni oqarib ketmasin
          className="contents"
        >
          <RoomRefBridge roomRef={roomRef} />
          <RoomAudioRenderer />
          {children}
          <LiveConnectionBanner
            retry={retry}
            notice={notice}
            deviceError={deviceError}
            onDismissDevice={() => setDeviceError(null)}
            onRetryNow={() => {
              attemptRef.current = Math.max(attemptRef.current, 1);
              setRetry({ attempt: attemptRef.current });
              reconnectNow();
            }}
          />
          {showFloatingPiP && (
            <FloatingTeacherPiP
              streamState={streamState}
              onExpand={() => router.push(`/teacher/live/${encodeURIComponent(streamState.roomId)}`)}
              onEnd={endStream}
              onMediaChange={rememberMedia}
            />
          )}
        </LiveKitRoom>
      ) : (
        children
      )}
    </LiveStreamContext.Provider>
  );
}

function RoomRefBridge({ roomRef }: { roomRef: React.MutableRefObject<Room | null> }) {
  const room = useRoomContext();
  useEffect(() => {
    roomRef.current = room;
    return () => {
      roomRef.current = null;
    };
  }, [room, roomRef]);
  return null;
}

/** Brauzer internet holatini kuzatadi. */
function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    const t = setTimeout(update, 0);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      clearTimeout(t);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/**
 * Ustozga efir aloqasi holatini ko'rsatadi: internet uzilishi, qayta ulanish,
 * sust internet va qurilma xatolari. Barcha sahifalarda ko'rinadi.
 */
function LiveConnectionBanner({
  retry,
  notice,
  deviceError,
  onDismissDevice,
  onRetryNow,
}: {
  retry: RetryState | null;
  notice: string | null;
  deviceError: string | null;
  onDismissDevice: () => void;
  onRetryNow: () => void;
}) {
  const state = useConnectionState();
  const online = useOnline();
  const { localParticipant } = useLocalParticipant();
  const { quality } = useConnectionQualityIndicator({ participant: localParticipant });

  type Tone = "red" | "amber" | "green";
  let banner: { tone: Tone; icon: React.ReactNode; text: string; action?: React.ReactNode } | null = null;

  if (retry?.fatal) {
    banner = {
      tone: "red",
      icon: <AlertTriangle className="w-4 h-4" />,
      text: retry.fatal,
      action: (
        <button onClick={onRetryNow} className="underline font-bold cursor-pointer">
          Shu oynada davom ettirish
        </button>
      ),
    };
  } else if (!online) {
    banner = {
      tone: "red",
      icon: <WifiOff className="w-4 h-4" />,
      text: "Internet uzildi. Efir yopilmaydi — internet qaytishi bilan avtomatik ulanadi.",
    };
  } else if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) {
    banner = {
      tone: "amber",
      icon: <RefreshCw className="w-4 h-4 animate-spin" />,
      text: "Aloqa beqaror — qayta ulanmoqda. O'quvchilar xonadan chiqib ketmaydi.",
    };
  } else if (retry && state !== ConnectionState.Connected) {
    banner = {
      tone: "amber",
      icon: <RefreshCw className="w-4 h-4 animate-spin" />,
      text: `Aloqa uzildi — qayta ulanmoqda (${retry.attempt}-urinish)...`,
      action: (
        <button onClick={onRetryNow} className="underline font-bold cursor-pointer">
          Hozir urinish
        </button>
      ),
    };
  } else if (state === ConnectionState.Connected && (quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost)) {
    banner = {
      tone: "amber",
      icon: <Wifi className="w-4 h-4" />,
      text: "Internet sust — o'quvchilarda tasvir qotishi mumkin. Kamerani o'chirsangiz, ovoz va ekran barqarorroq bo'ladi.",
    };
  } else if (notice) {
    banner = { tone: "green", icon: <CheckCircle2 className="w-4 h-4" />, text: notice };
  }

  const tones: Record<Tone, string> = {
    red: "bg-red-600 text-white",
    amber: "bg-amber-400 text-amber-950",
    green: "bg-emerald-600 text-white",
  };

  if (!banner && !deviceError) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[min(640px,calc(100vw-24px))] space-y-2 pointer-events-none">
      {banner && (
        <div
          role="status"
          className={`pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-2xl shadow-2xl text-xs font-semibold animate-fade-in ${tones[banner.tone]}`}
        >
          <span className="shrink-0">{banner.icon}</span>
          <span className="flex-1">{banner.text}</span>
          {banner.action}
        </div>
      )}
      {deviceError && (
        <div
          role="alert"
          className="pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-2xl shadow-2xl text-xs font-semibold bg-red-600 text-white animate-fade-in"
        >
          <VideoOff className="w-4 h-4 shrink-0" />
          <span className="flex-1">{deviceError}</span>
          <button onClick={onDismissDevice} aria-label="Yopish" className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Floating Teacher PiP Widget — Appears on all pages when teacher navigates away
 */
function FloatingTeacherPiP({
  streamState,
  onExpand,
  onEnd,
  onMediaChange,
}: {
  streamState: StreamState;
  onExpand: () => void;
  onEnd: () => Promise<void>;
  onMediaChange: (prefs: MediaPrefs) => void;
}) {
  const { isCameraEnabled, isMicrophoneEnabled, localParticipant } = useLocalParticipant();
  const connectionState = useConnectionState();

  const cameraTracks = useTracks([Track.Source.Camera]);
  const participants = useParticipants();

  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isEnding, setIsEnding] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Timer
  useEffect(() => {
    const startTime = streamState.startedAt ? new Date(streamState.startedAt).getTime() : Date.now();
    const interval = setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startTime) / 1000)));
    }, 1000);
    return () => clearInterval(interval);
  }, [streamState.startedAt]);

  const formatTimer = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    const mm = `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    return hours > 0 ? `${hours}:${mm}` : mm;
  };

  const handleConfirmEnd = async () => {
    setIsEnding(true);
    try {
      await onEnd();
    } catch (e) {
      console.error("PiP end stream error:", e);
    } finally {
      setIsEnding(false);
      setShowConfirmModal(false);
    }
  };

  const toggleMic = async () => {
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
      onMediaChange({ mic: localParticipant.isMicrophoneEnabled, camera: localParticipant.isCameraEnabled });
    } catch (e) {
      console.error("Mic toggle error:", e);
    }
  };

  const toggleCamera = async () => {
    try {
      await localParticipant.setCameraEnabled(!isCameraEnabled);
      onMediaChange({ mic: localParticipant.isMicrophoneEnabled, camera: localParticipant.isCameraEnabled });
    } catch (e) {
      console.error("Camera toggle error:", e);
    }
  };

  const localCameraTrack = cameraTracks.find((t) => t.participant.identity === localParticipant?.identity);
  const connected = connectionState === ConnectionState.Connected;

  return (
    <>
      <aside
        aria-label="Jonli efir boshqaruv paneli"
        className="fixed bottom-5 right-5 z-50 w-80 sm:w-96 rounded-2xl bg-white dark:bg-neutral-900 border-2 border-rose-500 shadow-2xl shadow-rose-500/20 overflow-hidden animate-fade-in transition-all ring-1 ring-black/5"
      >
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-rose-50/70 dark:bg-rose-950/30 border-b border-rose-100 dark:border-rose-900/50">
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span className="text-xs font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider">Jonli Efirda</span>
            <span className="text-xs font-mono font-bold text-neutral-800 dark:text-neutral-200 bg-white dark:bg-neutral-800 px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700 shadow-xs">
              {formatTimer(elapsedSeconds)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1 bg-white dark:bg-neutral-800 px-2 py-0.5 rounded-md border border-neutral-200 dark:border-neutral-700">
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {participants.length}
            </span>
            <button
              onClick={onExpand}
              title="Kattalashtirish va efir sahifasiga qaytish"
              className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 transition-colors cursor-pointer"
            >
              <Maximize2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </button>
          </div>
        </div>

        <div className="p-3.5 space-y-3 bg-white dark:bg-neutral-900">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-neutral-900 dark:text-white truncate max-w-[200px]">
                {streamState.roomName}
              </h4>
              <p
                className={`text-xs font-semibold flex items-center gap-1 mt-0.5 ${
                  connected ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${connected ? "bg-emerald-500" : "bg-amber-500"}`} />
                {connected ? "Efir uzluksiz davom etmoqda" : "Qayta ulanmoqda..."}
              </p>
            </div>

            <div className="w-16 h-12 rounded-lg bg-black border border-neutral-300 dark:border-neutral-700 overflow-hidden relative shrink-0 flex items-center justify-center shadow-xs">
              {isCameraEnabled && localCameraTrack?.publication ? (
                <VideoTrack trackRef={localCameraTrack} className="w-full h-full object-cover" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-600 dark:text-blue-300 flex items-center justify-center text-xs font-bold">
                  {localParticipant?.name?.[0]?.toUpperCase() || "U"}
                </div>
              )}
              <div className="absolute bottom-0.5 right-0.5">
                {isMicrophoneEnabled ? (
                  <Mic className="w-3 h-3 text-emerald-400 bg-black/60 rounded-full p-0.5" />
                ) : (
                  <MicOff className="w-3 h-3 text-rose-400 bg-black/60 rounded-full p-0.5" />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <button
              onClick={toggleMic}
              className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isMicrophoneEnabled
                  ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
                  : "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 hover:bg-rose-100"
              }`}
            >
              {isMicrophoneEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>{isMicrophoneEnabled ? "Mikrofon" : "O'chiq"}</span>
            </button>

            <button
              onClick={toggleCamera}
              className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isCameraEnabled
                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800 hover:bg-blue-100"
                  : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200"
              }`}
            >
              {isCameraEnabled ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
              <span>{isCameraEnabled ? "Kamera" : "O'chiq"}</span>
            </button>

            <button
              onClick={onExpand}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all shadow-sm"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Ochish</span>
            </button>

            <button
              onClick={() => setShowConfirmModal(true)}
              disabled={isEnding}
              title="Efirni tugatish"
              className="p-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer shrink-0 shadow-sm disabled:opacity-50"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <ConfirmModal
        isOpen={showConfirmModal}
        onClose={() => setShowConfirmModal(false)}
        onConfirm={handleConfirmEnd}
        title="Jonli efirni yakunlash"
        description="Rostdan ham jonli efirni yakunlamoqchimisiz? Barcha o'quvchilar uchun dars to'xtatiladi."
        confirmText="Ha, efirni tugatish"
        cancelText="Bekor qilish"
        variant="danger"
        isLoading={isEnding}
      />
    </>
  );
}
