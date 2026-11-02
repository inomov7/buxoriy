"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  VideoTrack,
  useLocalParticipant,
  useTracks,
  useParticipants,
  useChat,
  VideoConference,
  useRoomContext,
  MediaDeviceMenu,
} from "@livekit/components-react";
import "@livekit/components-styles";
import { Track, RoomEvent, DisconnectReason, type RemoteParticipant } from "livekit-client";
import {
  Loader2,
  ArrowLeft,
  Radio,
  Users,
  ShieldAlert,
  Sparkles,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Monitor,
  MonitorOff,
  MessageSquare,
  Maximize2,
  Minimize2,
  Move,
  Send,
  Columns,
  Layers,
  Grid,
  PhoneOff,
  ArrowLeftRight,
  ClipboardCheck,
  Hand,
  RefreshCw,
  Settings2,
  Presentation,
  X,
} from "lucide-react";
import { LiveAttendanceModal } from "./live-attendance-modal";
import { useLiveStream } from "./live-stream-context";
import { LIVE_ROOM_OPTIONS, decodeLiveMessage, encodeLiveMessage } from "./live-config";
import { PresentationLauncher, PresentationStage, usePresentation } from "./presentation";

interface LiveClassroomProps {
  roomName: string;
  userName?: string;
  /** Mehmon havolasidagi kalit (ustoz ulashgan) */
  guestKey?: string;
  onLeave?: () => void;
  isTeacher?: boolean;
}

export function LiveClassroom({ roomName, userName, guestKey, onLeave, isTeacher = true }: LiveClassroomProps) {
  const [token, setToken] = useState<string>("");
  const [wsUrl, setWsUrl] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [reconnecting, setReconnecting] = useState(false);
  const retryRef = useRef(0);

  // Aloqa butunlay uzilsa (LiveKit o'zi tiklay olmasa) — yangi token bilan qayta ulanamiz
  const handleDisconnected = useCallback((reason?: DisconnectReason) => {
    if (
      reason === DisconnectReason.CLIENT_INITIATED ||
      reason === DisconnectReason.DUPLICATE_IDENTITY ||
      reason === DisconnectReason.PARTICIPANT_REMOVED
    ) {
      return;
    }
    retryRef.current += 1;
    setReconnecting(true);
    const delay = Math.min(1000 * 2 ** (retryRef.current - 1), 15_000);
    setTimeout(() => setReloadKey((k) => k + 1), delay);
  }, []);

  const handleConnected = useCallback(() => {
    retryRef.current = 0;
    setReconnecting(false);
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function fetchToken() {
      if (reloadKey === 0) setIsLoading(true);
      setError("");
      try {
        const query = new URLSearchParams({
          room: roomName,
          ...(userName ? { username: userName } : {}),
          ...(guestKey ? { key: guestKey } : {}),
        });

        const res = await fetch(`/api/v1/livekit/token?${query.toString()}`);
        const data = await res.json();

        if (!res.ok || !data.token) {
          throw new Error(data.error || "Token olishda xatolik yuz berdi");
        }

        if (isMounted) {
          setToken(data.token);
          setWsUrl(data.wsUrl);
        }
      } catch (err: any) {
        if (isMounted) {
          if (reloadKey > 0) {
            // qayta ulanish paytida tarmoq yo'q — biroz kutib yana urinamiz
            setTimeout(() => isMounted && setReloadKey((k) => k + 1), 5000);
          } else {
            setError(err.message || "LiveKit serveriga ulanishda xatolik");
          }
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    fetchToken();

    return () => {
      isMounted = false;
    };
  }, [roomName, userName, guestKey, reloadKey]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] p-8 rounded-3xl bg-card border border-border shadow-xl space-y-4 animate-fade-in">
        <div className="relative">
          <div className="w-16 h-16 rounded-full gradient-primary flex items-center justify-center animate-pulse">
            <Radio className="w-8 h-8 text-white" />
          </div>
          <Loader2 className="w-6 h-6 animate-spin text-primary absolute -bottom-1 -right-1" />
        </div>
        <div className="text-center space-y-1">
          <h3 className="text-lg font-bold text-foreground">
            Jonli efirga ulanmoqda...
          </h3>
          <p className="text-xs text-muted-foreground font-mono">
            Xona: {roomName} • LiveKit Cloud (alif-academy)
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] p-8 rounded-3xl bg-destructive/10 border border-destructive/30 text-center space-y-4">
        <ShieldAlert className="w-12 h-12 text-destructive" />
        <div>
          <h3 className="text-base font-bold text-destructive">
            Ulanishda xatolik yuz berdi
          </h3>
          <p className="text-xs text-muted-foreground mt-1 max-w-md">{error}</p>
        </div>
        {onLeave && (
          <button
            onClick={onLeave}
            className="px-4 py-2 rounded-xl border border-border text-xs font-semibold hover:bg-muted cursor-pointer"
          >
            Orqaga qaytish
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex flex-col rounded-3xl overflow-hidden border border-border bg-black shadow-2xl h-[780px] w-full">
      <LiveKitRoom
        video={false}
        audio={false}
        token={token}
        serverUrl={wsUrl}
        connect={true}
        options={LIVE_ROOM_OPTIONS}
        onConnected={handleConnected}
        onDisconnected={handleDisconnected}
        data-lk-theme="default"
        className="w-full h-full"
      >
        {reconnecting && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-amber-400 text-amber-950 text-xs font-semibold shadow-2xl flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            Aloqa uzildi — qayta ulanmoqda...
          </div>
        )}
        <RoomAudioRenderer />
        <ClassroomView roomName={roomName} onLeave={onLeave} isTeacher={isTeacher} />
      </LiveKitRoom>
    </div>
  );
}

/**
 * ClassroomView — Supports Dual Stream (Screen Share + Camera PiP simultaneously)
 */
export function ClassroomView({
  roomName,
  onLeave,
  isTeacher,
}: {
  roomName: string;
  onLeave?: () => void;
  isTeacher?: boolean;
}) {
  const room = useRoomContext();
  const { rememberMedia } = useLiveStream();
  const {
    isCameraEnabled,
    isMicrophoneEnabled,
    isScreenShareEnabled,
    localParticipant,
  } = useLocalParticipant();

  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);
  const [isMutingAll, setIsMutingAll] = useState(false);
  const [mutingIdentity, setMutingIdentity] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const screenTracks = useTracks([Track.Source.ScreenShare]);
  const cameraTracks = useTracks([Track.Source.Camera]);
  const participants = useParticipants();
  const { chatMessages, send, isSending } = useChat();

  const [layoutMode, setLayoutMode] = useState<"pip" | "split" | "standard">("pip");
  const [pipPosition, setPipPosition] = useState<"bottom-right" | "top-right" | "bottom-left" | "top-left">("bottom-right");
  const [isPiPMinimized, setIsPiPMinimized] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isAttendanceOpen, setIsAttendanceOpen] = useState(false);
  const [messageInput, setMessageInput] = useState("");
  const chatScrollRef = useRef<HTMLDivElement>(null);
  // Qo'l ko'targan o'quvchilar: identity → ism
  const [raisedHands, setRaisedHands] = useState<Record<string, string>>({});
  const [myHandRaised, setMyHandRaised] = useState(false);
  const [lessonEnded, setLessonEnded] = useState(false);
  // Taqdimot (PDF, rasmlar, video, doska) — hamma qurilmada sinxron
  const presentation = usePresentation(roomName, Boolean(isTeacher));
  const [isLauncherOpen, setIsLauncherOpen] = useState(false);

  // Ustoz mikrofon/kamerani o'zgartirsa — qayta ulanishda shu holat tiklanadi
  const syncMedia = () => {
    if (!isTeacher || !localParticipant) return;
    rememberMedia({ mic: localParticipant.isMicrophoneEnabled, camera: localParticipant.isCameraEnabled });
  };

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages]);

  const [isSwapped, setIsSwapped] = useState(false);

  const activeScreenTrack = screenTracks[0];
  const activeCameraTrack = isTeacher
    ? (cameraTracks.find((t) => t.participant.isLocal) || cameraTracks[0])
    : (activeScreenTrack
        ? (cameraTracks.find((t) => t.participant.identity === activeScreenTrack.participant.identity) ||
           cameraTracks.find((t) => !t.participant.isLocal) ||
           cameraTracks[0])
        : (cameraTracks.find((t) => !t.participant.isLocal) || cameraTracks[0]));

  const hasScreen = !!activeScreenTrack;
  const hasCamera = !!activeCameraTrack;
  const isDualActive = isCameraEnabled && isScreenShareEnabled;

  const mainTrack = isSwapped ? activeCameraTrack : activeScreenTrack;
  const pipTrack = isSwapped ? activeScreenTrack : activeCameraTrack;

  // Toggle Dual Stream: turns BOTH screen and camera ON simultaneously
  const handleToggleDualStream = async () => {
    if (!localParticipant) return;
    try {
      if (isDualActive) {
        // If both are active, toggle off screen share, keep camera
        await localParticipant.setScreenShareEnabled(false);
      } else {
        // Turn both ON!
        if (!isCameraEnabled) {
          await localParticipant.setCameraEnabled(true);
        }
        if (!isScreenShareEnabled) {
          await localParticipant.setScreenShareEnabled(true);
        }
      }
      syncMedia();
    } catch (err: any) {
      console.error("Dual stream error:", err);
      syncMedia();
    }
  };

  const handleToggleCamera = async () => {
    if (!localParticipant) return;
    try {
      await localParticipant.setCameraEnabled(!isCameraEnabled);
      syncMedia();
    } catch (err: any) {
      console.error("Camera error:", err);
    }
  };

  const handleToggleScreenShare = async () => {
    if (!localParticipant) return;
    try {
      await localParticipant.setScreenShareEnabled(!isScreenShareEnabled);
    } catch (err: any) {
      console.error("Screen share error:", err);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 3500);
  };

  // Mute All Students
  const handleMuteAll = async () => {
    if (isMutingAll) return;
    setIsMutingAll(true);
    try {
      if (room && localParticipant) {
        const payload = new TextEncoder().encode(
          JSON.stringify({
            type: "MUTE_ALL",
            by: localParticipant.name || localParticipant.identity || "Ustoz",
            timestamp: Date.now(),
          })
        );
        await room.localParticipant.publishData(payload, { reliable: true });
      }

      await fetch("/api/v1/livekit/mute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: roomName, muteAll: true }),
      });

      showToast("🔇 Barcha o'quvchilar ovozsiz qilindi");
    } catch (err: any) {
      console.error("Mute all error:", err);
      showToast("Xatolik: " + (err.message || "Ovozsiz qilib bo'lmadi"));
    } finally {
      setIsMutingAll(false);
    }
  };

  // Mute Single Participant
  const handleMuteParticipant = async (identity: string, name?: string) => {
    if (mutingIdentity) return;
    setMutingIdentity(identity);
    try {
      if (room && localParticipant) {
        const payload = new TextEncoder().encode(
          JSON.stringify({
            type: "MUTE_PARTICIPANT",
            targetIdentity: identity,
            by: localParticipant.name || localParticipant.identity || "Ustoz",
            // eslint-disable-next-line react-hooks/purity -- click handler ichida, render paytida emas
            timestamp: Date.now(),
          })
        );
        await room.localParticipant.publishData(payload, {
          reliable: true,
          destinationIdentities: [identity],
        });
      }

      await fetch("/api/v1/livekit/mute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: roomName, identity }),
      });

      showToast(`🔇 ${name || identity} ovozsiz qilindi`);
    } catch (err: any) {
      console.error("Mute participant error:", err);
      showToast("Xatolik: " + (err.message || "Ovozsiz qilib bo'lmadi"));
    } finally {
      setMutingIdentity(null);
    }
  };

  // Xonadagi xabarlar: ovozsiz qilish, qo'l ko'tarish, dars yakuni
  useEffect(() => {
    if (!room) return;
    const handleDataReceived = (payload: Uint8Array, participant?: RemoteParticipant) => {
      const data = decodeLiveMessage(payload);
      if (!data) return;
      if (data.type === "MUTE_ALL" && !isTeacher) {
        localParticipant.setMicrophoneEnabled(false);
        showToast("🔇 O'qituvchi barcha o'quvchilarni ovozsiz qildi");
      } else if (data.type === "MUTE_PARTICIPANT" && data.targetIdentity === localParticipant.identity) {
        localParticipant.setMicrophoneEnabled(false);
        showToast("🔇 O'qituvchi mikrofoningizni o'chirdi");
      } else if (data.type === "RAISE_HAND" && isTeacher && participant) {
        const name = data.name || participant.name || participant.identity;
        setRaisedHands((prev) => {
          const next = { ...prev };
          if (data.raised) next[participant.identity] = name;
          else delete next[participant.identity];
          return next;
        });
        if (data.raised) showToast(`✋ ${name} qo'l ko'tardi`);
      } else if (data.type === "LOWER_HAND" && data.targetIdentity === localParticipant.identity) {
        setMyHandRaised(false);
        showToast("Ustoz qo'lingizni tushirdi");
      } else if (data.type === "LESSON_ENDED" && !isTeacher) {
        setLessonEnded(true);
      }
    };

    // Chiqib ketgan o'quvchining qo'li ro'yxatda qolib ketmasin
    const handleLeft = (participant: RemoteParticipant) => {
      setRaisedHands((prev) => {
        if (!(participant.identity in prev)) return prev;
        const next = { ...prev };
        delete next[participant.identity];
        return next;
      });
    };

    room.on(RoomEvent.DataReceived, handleDataReceived);
    room.on(RoomEvent.ParticipantDisconnected, handleLeft);
    return () => {
      room.off(RoomEvent.DataReceived, handleDataReceived);
      room.off(RoomEvent.ParticipantDisconnected, handleLeft);
    };
  }, [room, localParticipant, isTeacher]);

  const toggleMyHand = async () => {
    const raised = !myHandRaised;
    setMyHandRaised(raised);
    try {
      await room.localParticipant.publishData(
        encodeLiveMessage({ type: "RAISE_HAND", raised, name: localParticipant.name || undefined }),
        { reliable: true }
      );
    } catch {
      setMyHandRaised(!raised);
    }
  };

  const lowerHand = async (identity: string) => {
    setRaisedHands((prev) => {
      const next = { ...prev };
      delete next[identity];
      return next;
    });
    try {
      await room.localParticipant.publishData(encodeLiveMessage({ type: "LOWER_HAND", targetIdentity: identity }), {
        reliable: true,
        destinationIdentities: [identity],
      });
    } catch {
      // o'quvchi chiqib ketgan bo'lishi mumkin
    }
  };

  const raisedCount = Object.keys(raisedHands).length;

  const students = participants.filter((p) => !p.isLocal);
  const activeMicsCount = participants.filter((p) => p.isMicrophoneEnabled && !p.isLocal).length;

  const handleToggleMicrophone = async () => {
    if (!localParticipant) return;
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
      syncMedia();
    } catch (err: any) {
      console.error("Microphone error:", err);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim()) return;
    try {
      await send(messageInput.trim());
      setMessageInput("");
    } catch (err) {
      console.error("Chat send error:", err);
    }
  };

  const cyclePiPPosition = () => {
    const list: Array<"bottom-right" | "top-right" | "bottom-left" | "top-left"> = [
      "bottom-right",
      "bottom-left",
      "top-left",
      "top-right",
    ];
    const next = (list.indexOf(pipPosition) + 1) % list.length;
    setPipPosition(list[next]);
  };

  const pipPositionClass = {
    "bottom-right": "bottom-24 right-6",
    "top-right": "top-16 right-6",
    "bottom-left": "bottom-24 left-6",
    "top-left": "top-16 left-6",
  }[pipPosition];

  // If teacher selects standard LiveKit conference layout
  if (layoutMode === "standard") {
    return (
      <div data-lk-theme="default" className="relative w-full h-full flex flex-col">
        <div className="absolute top-3 right-4 z-40">
          <button
            onClick={() => setLayoutMode("pip")}
            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Dual-Stream (Ekran + Kamera PiP)</span>
          </button>
        </div>
        <VideoConference />
      </div>
    );
  }

  return (
    <div data-lk-theme="default" className="relative w-full h-full flex flex-col bg-neutral-950 overflow-hidden select-none">
      {lessonEnded && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-6">
          <div className="max-w-sm text-center space-y-3">
            <div className="w-16 h-16 mx-auto rounded-3xl bg-white/10 flex items-center justify-center">
              <Radio className="w-8 h-8 text-white" />
            </div>
            <h3 className="text-xl font-bold text-white">Dars yakunlandi</h3>
            <p className="text-sm text-white/70">Ustoz jonli efirni tugatdi. Qatnashganingiz uchun rahmat!</p>
            {onLeave && (
              <button
                type="button"
                onClick={onLeave}
                className="px-5 py-2.5 rounded-xl bg-white text-neutral-900 text-sm font-bold cursor-pointer"
              >
                Chiqish
              </button>
            )}
          </div>
        </div>
      )}

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-neutral-900/95 border border-white/20 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 backdrop-blur-md animate-fade-in">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header Bar */}
      <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-6 py-3 bg-gradient-to-b from-black/90 via-black/60 to-transparent backdrop-blur-sm">
        <div className="flex items-center gap-3">
          {onLeave && (
            <button
              onClick={onLeave}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              title="Chiqish"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}

          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-red-600 text-white shadow-lg shadow-red-600/30 animate-pulse">
              <span className="w-2 h-2 rounded-full bg-white" />
              JONLI EFIR
            </span>
            <span className="font-mono text-xs font-bold text-white/90 bg-white/15 px-3 py-1 rounded-lg">
              {roomName}
            </span>
          </div>

          {/* Dual Stream Status Badge */}
          {isDualActive && (
            <span className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 text-[11px] font-bold animate-fade-in">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              Dual: Ekran + Kamera Faol
            </span>
          )}
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-2 text-xs">
          {isTeacher && raisedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setIsParticipantsOpen(true);
                setIsChatOpen(false);
              }}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-amber-950 font-bold animate-pulse cursor-pointer"
              title="Qo'l ko'targan o'quvchilar"
            >
              <Hand className="w-3.5 h-3.5" />
              {raisedCount}
            </button>
          )}
          {/* Layout switcher */}
          <div className="hidden md:flex items-center p-1 rounded-xl bg-white/10 backdrop-blur-md border border-white/10">
            <button
              onClick={() => setLayoutMode("pip")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all ${
                layoutMode === "pip"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-white/70 hover:text-white"
              }`}
              title="Ekran markazda, kamera burchakda"
            >
              <Layers className="w-3 h-3" />
              <span>PiP Rejim</span>
            </button>
            <button
              onClick={() => setLayoutMode("split")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all ${
                layoutMode === "split"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-white/70 hover:text-white"
              }`}
              title="Ekran va kamera yonma-yon"
            >
              <Columns className="w-3 h-3" />
              <span>Yonma-yon</span>
            </button>
            <button
              onClick={() => setLayoutMode("standard")}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white/70 hover:text-white flex items-center gap-1"
              title="Standart ko'rinish"
            >
              <Grid className="w-3 h-3" />
              <span>Standart</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsParticipantsOpen(!isParticipantsOpen);
              if (isChatOpen) setIsChatOpen(false);
            }}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-white/90 transition-all cursor-pointer"
            title="Qatnashuvchilarni ko'rish va boshqarish"
          >
            <Users className="w-3.5 h-3.5 text-blue-400" />
            <span className="font-semibold">{participants.length} ta qatnashuvchi</span>
            {activeMicsCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-[10px] text-white font-bold animate-pulse">
                {activeMicsCount} mic on
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Classroom Stage Area */}
      <div className="flex-1 w-full h-full relative overflow-hidden flex pt-14 pb-20">
        {/* Main Video Viewport */}
        <div className="flex-1 h-full relative flex items-center justify-center">
          {presentation.state ? (
            <div className="relative w-full h-full">
              <PresentationStage api={presentation} isTeacher={Boolean(isTeacher)} />
              {/* Taqdimot paytida ustoz kamerasi burchakda */}
              {hasCamera && (
                <div className="absolute bottom-20 right-4 z-20 w-40 sm:w-52 aspect-video rounded-xl overflow-hidden border-2 border-white/20 shadow-2xl bg-neutral-900">
                  <VideoTrack trackRef={activeCameraTrack} className="w-full h-full object-cover" />
                </div>
              )}
            </div>
          ) : (
          <>
          {/* SCENARIO 1: Both Screen Share & Camera are active */}
          {hasScreen && hasCamera && (
            <>
              {layoutMode === "split" ? (
                // Split Screen (Side by side)
                <div className="flex flex-col lg:flex-row w-full h-full gap-2 p-3">
                  <div className="flex-[2.5] relative rounded-2xl overflow-hidden bg-neutral-900 border border-white/10 flex items-center justify-center shadow-xl">
                    <VideoTrack trackRef={activeScreenTrack} className="w-full h-full object-contain" />
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-sm text-xs font-semibold text-white flex items-center gap-1.5">
                      <Monitor className="w-3.5 h-3.5 text-blue-400" />
                      <span>O&apos;qituvchi ekrani</span>
                    </div>
                  </div>
                  <div className="flex-1 relative rounded-2xl overflow-hidden bg-neutral-900 border border-white/10 flex items-center justify-center shadow-xl">
                    <VideoTrack trackRef={activeCameraTrack} className="w-full h-full object-cover" />
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-sm text-xs font-semibold text-white flex items-center gap-1.5">
                      <Video className="w-3.5 h-3.5 text-emerald-400" />
                      <span>O&apos;qituvchi kamerasi</span>
                    </div>
                  </div>
                </div>
              ) : (
                // PiP Mode: Screen is full, Camera floats in corner (or swapped)
                <div className="relative w-full h-full flex items-center justify-center p-2">
                  <VideoTrack
                    trackRef={mainTrack}
                    className={`w-full h-full rounded-2xl ${isSwapped ? "object-cover" : "object-contain"}`}
                  />

                  <div className="absolute top-3 left-4 px-3 py-1 rounded-xl bg-black/70 backdrop-blur-md text-xs font-semibold text-white border border-white/10 flex items-center gap-2">
                    {isSwapped ? (
                      <>
                        <Video className="w-3.5 h-3.5 text-emerald-400" />
                        <span>O&apos;qituvchi kamerasi</span>
                      </>
                    ) : (
                      <>
                        <Monitor className="w-3.5 h-3.5 text-blue-400" />
                        <span>Uzatilayotgan ekran</span>
                      </>
                    )}
                  </div>

                  {/* Floating PiP Tile */}
                  {!isPiPMinimized ? (
                    <div
                      className={`absolute ${pipPositionClass} z-20 w-64 sm:w-72 md:w-80 aspect-video rounded-2xl overflow-hidden shadow-2xl border-2 border-white/20 bg-neutral-900 group transition-all duration-300 ring-2 ring-primary/30`}
                    >
                      <VideoTrack
                        trackRef={pipTrack}
                        className={`w-full h-full ${isSwapped ? "object-contain bg-black" : "object-cover"}`}
                      />

                      {/* PiP Overlay Controls */}
                      <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-black/70 backdrop-blur-md p-1 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setIsSwapped(!isSwapped)}
                          className="p-1 rounded hover:bg-white/20 text-white cursor-pointer"
                          title="Asosiy oyna bilan almashtirish"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={cyclePiPPosition}
                          className="p-1 rounded hover:bg-white/20 text-white cursor-pointer"
                          title="Burchakni o'zgartirish"
                        >
                          <Move className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsPiPMinimized(true)}
                          className="p-1 rounded hover:bg-white/20 text-white cursor-pointer"
                          title="Kichraytirish"
                        >
                          <Minimize2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="absolute bottom-2 left-2 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/80 backdrop-blur-sm text-[10px] text-white font-medium">
                        <span className={`w-1.5 h-1.5 rounded-full ${isSwapped ? "bg-blue-400" : "bg-emerald-500 animate-pulse"}`} />
                        <span>{isSwapped ? "Uzatilayotgan ekran" : "O'qituvchi (Kamera)"}</span>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsPiPMinimized(false)}
                      className={`absolute ${pipPositionClass} z-20 px-3 py-1.5 rounded-full bg-black/80 backdrop-blur-sm border border-white/20 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xl hover:bg-black transition-all cursor-pointer`}
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>{isSwapped ? "Ekranni ko'rsatish" : "Kamerani ko'rsatish"}</span>
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {/* SCENARIO 2: Only Screen Share is active */}
          {hasScreen && !hasCamera && (
            <div className="relative w-full h-full flex items-center justify-center p-2">
              <VideoTrack trackRef={activeScreenTrack} className="w-full h-full object-contain rounded-2xl" />
              <div className="absolute top-3 left-4 px-3 py-1 rounded-xl bg-black/70 backdrop-blur-md text-xs font-semibold text-white border border-white/10 flex items-center gap-2">
                <Monitor className="w-3.5 h-3.5 text-blue-400" />
                <span>Uzatilayotgan ekran</span>
              </div>
            </div>
          )}

          {/* SCENARIO 3: Only Camera is active */}
          {!hasScreen && hasCamera && (
            <div className="relative w-full h-full flex items-center justify-center p-2">
              <VideoTrack trackRef={activeCameraTrack} className="w-full h-full object-contain rounded-2xl" />
              <div className="absolute bottom-4 left-4 px-3 py-1.5 rounded-xl bg-black/70 backdrop-blur-md text-xs font-semibold text-white border border-white/10 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{activeCameraTrack.participant.name || activeCameraTrack.participant.identity || "O'qituvchi"}</span>
              </div>
            </div>
          )}

          {/* SCENARIO 4: Neither Screen nor Camera is published yet */}
          {!hasScreen && !hasCamera && (
            isTeacher ? (
              <div className="flex flex-col items-center justify-center p-8 text-center space-y-5 max-w-lg">
                <div className="w-20 h-20 rounded-3xl bg-neutral-900 border border-white/10 flex items-center justify-center shadow-2xl">
                  <Radio className="w-10 h-10 text-primary animate-pulse" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-xl font-bold text-white">
                    Dars efiri boshlandi
                  </h3>
                  <p className="text-xs text-white/60 leading-relaxed">
                    O&apos;quvchilar ko&apos;rishi uchun kushingizga mos usulni tanlang. Bir vaqtning o&apos;zida ham ekraningizni, ham kamerangizni ulashingiz mumkin.
                  </p>
                </div>

                {/* Quick Launch Buttons */}
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full">
                  <button
                    type="button"
                    onClick={handleToggleDualStream}
                    className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>⚡ Ham Ekran, ham Kamera yoqish</span>
                  </button>
                </div>

                <div className="flex items-center gap-3 w-full">
                  <button
                    type="button"
                    onClick={handleToggleScreenShare}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Monitor className="w-3.5 h-3.5 text-blue-400" />
                    <span>Faqat Ekran</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleCamera}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Video className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Faqat Kamera</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center p-8 text-center space-y-4 max-w-md animate-fade-in">
                <div className="relative">
                  <div className="w-20 h-20 rounded-3xl bg-neutral-900 border border-white/10 flex items-center justify-center shadow-2xl">
                    <Radio className="w-10 h-10 text-rose-500 animate-pulse" />
                  </div>
                  <span className="absolute -top-1 -right-1 flex h-4 w-4">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500"></span>
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-xl font-bold text-white">
                    O&apos;qituvchi efirni boshlashini kuting...
                  </h3>
                  <p className="text-xs text-white/60 leading-relaxed">
                    O&apos;qituvchi kamera yoki ekranini ulagan zahoti video avtomatik paydo bo&apos;ladi. Savollaringiz bo&apos;lsa, jonli chat orqali yozishingiz mumkin.
                  </p>
                </div>
              </div>
            )
          )}
                  </>
          )}
        </div>

        {/* Collapsible Chat Sidebar Drawer */}
        {isChatOpen && (
          <div className="w-80 h-full border-l border-white/10 bg-neutral-900/95 backdrop-blur-xl flex flex-col z-20 animate-fade-in">
            <div className="p-3.5 border-b border-white/10 flex items-center justify-between">
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-primary" />
                <span>Jonli Chat</span>
              </h4>
              <button
                type="button"
                onClick={() => setIsChatOpen(false)}
                className="text-white/60 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div ref={chatScrollRef} className="flex-1 p-3 overflow-y-auto space-y-2.5 text-xs">
              {chatMessages.length === 0 ? (
                <div className="py-12 text-center text-white/40">
                  Hozircha xabarlar yo&apos;q
                </div>
              ) : (
                chatMessages.map((msg, i) => (
                  <div key={i} className="p-2.5 rounded-xl bg-white/5 border border-white/5 space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-white/50">
                      <span className="font-semibold text-white/80">{msg.from?.name || msg.from?.identity || "Foydalanuvchi"}</span>
                      <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <div className="text-white/90 text-xs break-words">{msg.message}</div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendMessage} className="p-2.5 border-t border-white/10 flex items-center gap-2">
              <input
                type="text"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                placeholder="Xabar yozing..."
                className="flex-1 h-9 px-3 rounded-xl bg-white/10 border border-white/10 text-xs text-white placeholder-white/40 outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={isSending || !messageInput.trim()}
                className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center disabled:opacity-40 hover:opacity-90 cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* Collapsible Participants & Moderation Drawer */}
        {isParticipantsOpen && (
          <div className="w-80 sm:w-96 h-full border-l border-white/10 bg-neutral-900/95 backdrop-blur-xl flex flex-col z-20 animate-fade-in">
            {/* Header */}
            <div className="p-3.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-400" />
                <h4 className="text-xs font-bold text-white">Qatnashuvchilar ({participants.length})</h4>
                {activeMicsCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {activeMicsCount} ta mic on
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsParticipantsOpen(false)}
                className="text-white/60 hover:text-white text-sm cursor-pointer p-1"
              >
                ✕
              </button>
            </div>

            {/* Quick Actions (Teacher Only) */}
            {isTeacher && (
              <div className="p-3 border-b border-white/10 bg-white/[0.02] space-y-2">
                <button
                  type="button"
                  onClick={handleMuteAll}
                  disabled={isMutingAll || students.length === 0}
                  className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20 transition-all cursor-pointer"
                  title="Barcha o'quvchilar mikrofonini o'chirish"
                >
                  {isMutingAll ? (
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                  ) : (
                    <MicOff className="w-4 h-4 text-white" />
                  )}
                  <span>Hammani ovozsiz qilish (Mute All)</span>
                </button>
                <div className="flex items-center justify-between text-[11px] text-white/50 px-1">
                  <span>Jami o&apos;quvchilar: {students.length}</span>
                  <span>Ochiq mikrofonlar: {activeMicsCount}</span>
                </div>
              </div>
            )}

            {/* Participants List */}
            <div className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
              {/* Local Participant (Teacher/Self) */}
              <div className="p-2.5 rounded-xl bg-blue-600/10 border border-blue-500/20 flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-blue-600/30 border border-blue-400/40 text-blue-300 font-bold flex items-center justify-center text-xs shrink-0">
                    {localParticipant.name?.slice(0, 2).toUpperCase() || "OZ"}
                  </div>
                  <div className="min-w-0">
                    <div className="text-white font-semibold truncate flex items-center gap-1.5">
                      <span>{localParticipant.name || localParticipant.identity || "Siz"}</span>
                      <span className="px-1.5 py-0.2 rounded text-[9px] bg-blue-500/20 text-blue-400 border border-blue-500/30 font-bold">
                        {isTeacher ? "Ustoz" : "Siz"}
                      </span>
                    </div>
                    <div className="text-[10px] text-white/50">
                      {isMicrophoneEnabled ? "Mikrofoningiz yoqilgan" : "Mikrofoningiz o'chiq"}
                    </div>
                  </div>
                </div>
                <div className="shrink-0">
                  {isMicrophoneEnabled ? (
                    <span className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center">
                      <Mic className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <span className="p-1.5 rounded-lg bg-white/10 text-white/40 flex items-center">
                      <MicOff className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
              </div>

              {/* Students List */}
              {students.length === 0 ? (
                <div className="py-12 text-center text-white/40 space-y-1">
                  <Users className="w-8 h-8 mx-auto text-white/20" />
                  <p>Hozircha o&apos;quvchilar ulanmagan</p>
                  <p className="text-[10px] text-white/30">O&apos;quvchilar mobil ilova orqali kirgach shu yerda paydo bo&apos;ladi</p>
                </div>
              ) : (
                [...students]
                  .sort((a, b) => Number(b.identity in raisedHands) - Number(a.identity in raisedHands))
                  .map((student) => {
                  const isSpeaking = student.isSpeaking;
                  const handUp = student.identity in raisedHands;
                  const isMicOn = student.isMicrophoneEnabled;
                  const isCurrentlyMuting = mutingIdentity === student.identity;

                  return (
                    <div
                      key={student.identity}
                      className={`p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                        isMicOn
                          ? "bg-white/[0.06] border-emerald-500/30 shadow-sm"
                          : "bg-white/[0.02] border-white/5"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-full font-bold flex items-center justify-center text-xs shrink-0 border ${
                            isMicOn
                              ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                              : "bg-white/10 border-white/10 text-white/70"
                          }`}
                        >
                          {(student.name || student.identity).slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-white font-medium truncate text-xs flex items-center gap-1.5">
                            {handUp && <Hand className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                            <span className="truncate">{student.name || student.identity}</span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            {isMicOn ? (
                              <span className="text-[10px] text-emerald-400 flex items-center gap-1 font-medium">
                                <span className={`w-1.5 h-1.5 rounded-full bg-emerald-400 ${isSpeaking ? "animate-ping" : ""}`} />
                                {isSpeaking ? "Gapirmoqda..." : "Mikrofon ochiq"}
                              </span>
                            ) : (
                              <span className="text-[10px] text-white/40 flex items-center gap-1">
                                <MicOff className="w-3 h-3" />
                                Ovozsiz
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Action Button: Teacher can Mute this student */}
                      {isTeacher && (
                        <div className="shrink-0 flex items-center gap-1.5">
                          {handUp && (
                            <button
                              type="button"
                              onClick={() => lowerHand(student.identity)}
                              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 border border-amber-400/40 cursor-pointer"
                              title="Savolga javob berildi — qo'lni tushirish"
                            >
                              Tushirish
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleMuteParticipant(student.identity, student.name)}
                            disabled={isCurrentlyMuting}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                              isMicOn
                                ? "bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40"
                                : "bg-white/5 hover:bg-white/10 text-white/60 border border-white/10"
                            }`}
                            title="Ushbu o'quvchini ovozsiz qilish (Mute)"
                          >
                            {isCurrentlyMuting ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <MicOff className="w-3 h-3" />
                            )}
                            <span>Mute</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Floating Bottom Control Bar */}
      <div className="absolute bottom-0 left-0 right-0 z-30 p-3 bg-gradient-to-t from-black via-black/80 to-transparent flex items-center justify-center">
        <div className="flex items-center gap-2 sm:gap-3 p-2 rounded-2xl bg-neutral-900/90 backdrop-blur-xl border border-white/10 shadow-2xl max-w-full overflow-x-auto">
          {/* Microphone */}
          <button
            type="button"
            onClick={handleToggleMicrophone}
            className={`p-3 rounded-xl transition-all cursor-pointer ${
              isMicrophoneEnabled
                ? "bg-white/10 hover:bg-white/20 text-white"
                : "bg-red-500/20 text-red-400 border border-red-500/40 hover:bg-red-500/30"
            }`}
            title={isMicrophoneEnabled ? "Mikrofonni o'chirish" : "Mikrofonni yoqish"}
          >
            {isMicrophoneEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          {isTeacher && (
            <MediaDeviceMenu
              kind="audioinput"
              title="Mikrofonni tanlash"
              className="!p-2 !rounded-xl !bg-white/10 hover:!bg-white/20 !text-white"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </MediaDeviceMenu>
          )}

          {!isTeacher && (
            <button
              type="button"
              onClick={toggleMyHand}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                myHandRaised
                  ? "bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/30"
                  : "bg-white/10 hover:bg-white/20 text-white"
              }`}
              title="Savol berish uchun qo'l ko'tarish"
            >
              <Hand className="w-4 h-4" />
              <span className="whitespace-nowrap">{myHandRaised ? "Qo'lni tushirish" : "Qo'l ko'tarish"}</span>
            </button>
          )}

          {isTeacher && (
            <>
              {/* Camera */}
              <button
                type="button"
                onClick={handleToggleCamera}
                className={`p-3 rounded-xl transition-all cursor-pointer ${
                  isCameraEnabled
                    ? "bg-white/10 hover:bg-white/20 text-white"
                    : "bg-red-500/20 text-red-400 border border-red-500/40 hover:bg-red-500/30"
                }`}
                title={isCameraEnabled ? "Kamerani o'chirish" : "Kamerani yoqish"}
              >
                {isCameraEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              </button>
              <MediaDeviceMenu
                kind="videoinput"
                title="Kamerani tanlash"
                className="!p-2 !rounded-xl !bg-white/10 hover:!bg-white/20 !text-white"
              >
                <Settings2 className="w-3.5 h-3.5" />
              </MediaDeviceMenu>

              {/* Screen Share */}
              <button
                type="button"
                onClick={handleToggleScreenShare}
                className={`p-3 rounded-xl transition-all cursor-pointer ${
                  isScreenShareEnabled
                    ? "bg-blue-600 text-white shadow-lg shadow-blue-500/30"
                    : "bg-white/10 hover:bg-white/20 text-white"
                }`}
                title={isScreenShareEnabled ? "Ekran ulashni to'xtatish" : "Ekranni ulash"}
              >
                {isScreenShareEnabled ? <Monitor className="w-4 h-4" /> : <MonitorOff className="w-4 h-4" />}
              </button>

              {/* Divider */}
              <div className="h-6 w-[1px] bg-white/20 mx-1" />

              {/* DUAL MODE BUTTON: Ham Ekran, ham Kamera */}
              <button
                type="button"
                onClick={handleToggleDualStream}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  isDualActive
                    ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg shadow-emerald-500/30 ring-2 ring-emerald-400/50"
                    : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-500/20"
                }`}
                title="Bir vaqtda ham ekran, ham kamerani ulash"
              >
                <Sparkles className={`w-3.5 h-3.5 ${isDualActive ? "text-amber-300" : "text-white"}`} />
                <span className="whitespace-nowrap">
                  {isDualActive ? "Dual: Ekran + Kamera ✓" : "Ham Ekran, ham Kamera"}
                </span>
              </button>
            </>
          )}

          {/* Taqdimot: fayl/video/doska ochish va yopish (Teacher only) */}
          {isTeacher && (
            <>
              <button
                type="button"
                onClick={() => setIsLauncherOpen(true)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                  presentation.state
                    ? "bg-amber-400 text-amber-950 shadow-lg shadow-amber-400/30"
                    : "bg-white/10 hover:bg-white/20 text-white"
                }`}
                title="PDF, rasm yoki videoni hamma o'quvchilarga ko'rsatish"
              >
                <Presentation className="w-4 h-4" />
                <span className="whitespace-nowrap">Taqdimot</span>
              </button>
              {presentation.state && (
                <button
                  type="button"
                  onClick={() => presentation.open(null).catch(() => {})}
                  className="p-3 rounded-xl bg-white/10 hover:bg-red-500/30 text-white transition-all cursor-pointer"
                  title="Taqdimotni yopish — o'quvchilar yana kamera/ekranni ko'radi"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </>
          )}

          {/* Davomat & 5-ballik Baholash Button (Teacher only) */}
          {isTeacher && (
            <button
              type="button"
              onClick={() => setIsAttendanceOpen(true)}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
              title="Dars davomati va 5 ballik baholash"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span className="whitespace-nowrap">Davomat & Baho (1-5★)</span>
            </button>
          )}

          {/* Qatnashuvchilar Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsParticipantsOpen(!isParticipantsOpen);
              if (isChatOpen) setIsChatOpen(false);
            }}
            className={`p-3 rounded-xl transition-all relative cursor-pointer ${
              isParticipantsOpen
                ? "bg-blue-600 text-white shadow-lg shadow-blue-500/30"
                : "bg-white/10 hover:bg-white/20 text-white"
            }`}
            title="Qatnashuvchilar va mikrofonlarni boshqarish"
          >
            <Users className="w-4 h-4" />
            {activeMicsCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-[10px] font-bold text-white flex items-center justify-center animate-pulse">
                {activeMicsCount}
              </span>
            )}
          </button>

          {/* Chat Toggle */}
          <button
            type="button"
            onClick={() => {
              setIsChatOpen(!isChatOpen);
              if (isParticipantsOpen) setIsParticipantsOpen(false);
            }}
            className={`p-3 rounded-xl transition-all relative cursor-pointer ${
              isChatOpen
                ? "bg-primary text-white shadow-lg"
                : "bg-white/10 hover:bg-white/20 text-white"
            }`}
            title="Chatni ochish"
          >
            <MessageSquare className="w-4 h-4" />
            {chatMessages.length > 0 && !isChatOpen && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary text-[10px] font-bold text-white flex items-center justify-center">
                {chatMessages.length}
              </span>
            )}
          </button>

          {/* Leave Button */}
          {onLeave && (
            <button
              type="button"
              onClick={onLeave}
              className="p-3 rounded-xl bg-red-600 hover:bg-red-700 text-white transition-all shadow-lg shadow-red-600/30 cursor-pointer ml-1"
              title="Efirni tark etish"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {isTeacher && isLauncherOpen && (
        <PresentationLauncher api={presentation} roomName={roomName} onClose={() => setIsLauncherOpen(false)} />
      )}

      {/* Live Attendance & 5-point Grading Modal */}
      {isTeacher && (
        <LiveAttendanceModal
          isOpen={isAttendanceOpen}
          onClose={() => setIsAttendanceOpen(false)}
          roomName={roomName}
        />
      )}
    </div>
  );
}
