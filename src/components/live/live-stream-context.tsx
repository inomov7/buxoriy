"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useLocalParticipant,
  useTracks,
  useParticipants,
} from "@livekit/components-react";
import "@livekit/components-styles";
import { Track } from "livekit-client";
import {
  Radio,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Maximize2,
  PhoneOff,
  Users,
  Sparkles,
  Layers,
} from "lucide-react";
import { ConfirmModal } from "@/components/shared/confirm-modal";

export interface StreamState {
  roomId: string;
  roomName: string;
  isLive: boolean;
  startedAt: string;
  token: string;
  wsUrl: string;
}

interface LiveStreamContextType {
  streamState: StreamState | null;
  startStream: (roomId: string, roomName: string, token: string, wsUrl: string) => Promise<void>;
  endStream: () => Promise<void>;
  isCurrentPageActiveRoom: boolean;
}

const LiveStreamContext = createContext<LiveStreamContextType>({
  streamState: null,
  startStream: async () => {},
  endStream: async () => {},
  isCurrentPageActiveRoom: false,
});

export const useLiveStream = () => useContext(LiveStreamContext);

export function LiveStreamProvider({ children }: { children: React.ReactNode }) {
  const [streamState, setStreamState] = useState<StreamState | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  // Load any active stream from localStorage on initial load
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("teacher_active_stream");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.isLive && parsed?.roomId) {
          // Verify with backend if room is still active
          fetch(`/api/v1/livekit/room-status?room=${encodeURIComponent(parsed.roomId)}`)
            .then((res) => res.json())
            .then((data) => {
              if (data?.isLive) {
                setStreamState(parsed);
              } else {
                sessionStorage.removeItem("teacher_active_stream");
              }
            })
            .catch(() => {});
        }
      }
    } catch (_) {}
  }, []);

  const startStream = useCallback(
    async (roomId: string, roomName: string, token: string, wsUrl: string) => {
      const newStream: StreamState = {
        roomId,
        roomName,
        isLive: true,
        startedAt: new Date().toISOString(),
        token,
        wsUrl,
      };

      try {
        // Inform backend that room is started
        await fetch("/api/v1/livekit/room-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room: roomId, action: "start", groupName: roomName }),
        });
      } catch (err) {
        console.error("Start room backend error:", err);
      }

      setStreamState(newStream);
      try {
        sessionStorage.setItem("teacher_active_stream", JSON.stringify(newStream));
      } catch (_) {}
    },
    []
  );

  const endStream = useCallback(async () => {
    if (streamState?.roomId) {
      try {
        await fetch("/api/v1/livekit/room-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room: streamState.roomId, action: "end" }),
        });
      } catch (err) {
        console.error("End room backend error:", err);
      }
    }

    setStreamState(null);
    try {
      sessionStorage.removeItem("teacher_active_stream");
    } catch (_) {}
  }, [streamState]);

  const activeRoomPath = streamState
    ? `/teacher/live/${encodeURIComponent(streamState.roomId)}`
    : "";
  const activeRoomAltPath = streamState ? `/teacher/live/${streamState.roomId}` : "";

  const isCurrentPageActiveRoom = Boolean(
    streamState &&
      (pathname === activeRoomPath ||
        pathname === activeRoomAltPath ||
        decodeURIComponent(pathname) === `/teacher/live/${streamState.roomId}` ||
        decodeURIComponent(pathname) === `/teacher/live/${decodeURIComponent(streamState.roomId)}`)
  );

  const showFloatingPiP = Boolean(streamState?.isLive) && !isCurrentPageActiveRoom;

  return (
    <LiveStreamContext.Provider
      value={{
        streamState,
        startStream,
        endStream,
        isCurrentPageActiveRoom,
      }}
    >
      {streamState?.isLive ? (
        <LiveKitRoom
          token={streamState.token}
          serverUrl={streamState.wsUrl}
          connect={true}
          video={false}
          audio={false}
          data-lk-theme="default"
          className="contents"
        >
          <RoomAudioRenderer />
          {children}
          {showFloatingPiP && (
            <FloatingTeacherPiP
              streamState={streamState}
              onExpand={() => router.push(`/teacher/live/${encodeURIComponent(streamState.roomId)}`)}
              onEnd={endStream}
            />
          )}
        </LiveKitRoom>
      ) : (
        children
      )}
    </LiveStreamContext.Provider>
  );
}

/**
 * Floating Teacher PiP Widget — Appears on all pages when teacher navigates away
 */
function FloatingTeacherPiP({
  streamState,
  onExpand,
  onEnd,
}: {
  streamState: StreamState;
  onExpand: () => void;
  onEnd: () => Promise<void>;
}) {
  const {
    isCameraEnabled,
    isMicrophoneEnabled,
    localParticipant,
  } = useLocalParticipant();

  const cameraTracks = useTracks([Track.Source.Camera]);
  const participants = useParticipants();

  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [isEnding, setIsEnding] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Timer
  useEffect(() => {
    const startTime = streamState.startedAt ? new Date(streamState.startedAt).getTime() : Date.now();
    const interval = setInterval(() => {
      const now = Date.now();
      setElapsedSeconds(Math.max(0, Math.floor((now - startTime) / 1000)));
    }, 1000);
    return () => clearInterval(interval);
  }, [streamState.startedAt]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const handleEndClick = () => {
    setShowConfirmModal(true);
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

  // Find local camera track if enabled
  const localCameraTrack = cameraTracks.find(
    (t) => t.participant.identity === localParticipant?.identity
  );

  return (
    <>
      <aside
        aria-label="Jonli efir boshqaruv paneli"
        className="fixed bottom-5 right-5 z-50 w-80 sm:w-96 rounded-2xl bg-white dark:bg-neutral-900 border-2 border-rose-500 shadow-2xl shadow-rose-500/20 overflow-hidden animate-fade-in transition-all ring-1 ring-black/5"
      >
        {/* Top Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-rose-50/70 dark:bg-rose-950/30 border-b border-rose-100 dark:border-rose-900/50">
          <div className="flex items-center gap-2">
            <span className="flex h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span className="text-xs font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider">
              Jonli Efirda
            </span>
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

        {/* Main Body */}
        <div className="p-3.5 space-y-3 bg-white dark:bg-neutral-900">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-neutral-900 dark:text-white truncate max-w-[200px]">
                {streamState.roomName}
              </h4>
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Efir uzluksiz davom etmoqda
              </p>
            </div>

            {/* Camera preview tile or Avatar */}
            <div className="w-16 h-12 rounded-lg bg-black border border-neutral-300 dark:border-neutral-700 overflow-hidden relative shrink-0 flex items-center justify-center shadow-xs">
              {isCameraEnabled && localCameraTrack?.publication ? (
                <VideoTrack
                  trackRef={localCameraTrack}
                  className="w-full h-full object-cover"
                />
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

          {/* Quick Action Buttons */}
          <div className="flex items-center gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
            {/* Toggle Mic */}
            <button
              onClick={() => localParticipant?.setMicrophoneEnabled(!isMicrophoneEnabled)}
              className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isMicrophoneEnabled
                  ? "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
                  : "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 hover:bg-rose-100"
              }`}
            >
              {isMicrophoneEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>{isMicrophoneEnabled ? "Mikrofon" : "O'chiq"}</span>
            </button>

            {/* Toggle Camera */}
            <button
              onClick={() => localParticipant?.setCameraEnabled(!isCameraEnabled)}
              className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isCameraEnabled
                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800 hover:bg-blue-100"
                  : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-200"
              }`}
            >
              {isCameraEnabled ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
              <span>{isCameraEnabled ? "Kamera" : "O'chiq"}</span>
            </button>

            {/* Expand Button */}
            <button
              onClick={onExpand}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all shadow-sm"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Ochish</span>
            </button>

            {/* End Stream Button */}
            <button
              onClick={handleEndClick}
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
