"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRoomContext } from "@livekit/components-react";
import { RoomEvent, type RemoteParticipant } from "livekit-client";
import {
  ChevronLeft,
  ChevronRight,
  X,
  Upload,
  FileText,
  Film,
  Loader2,
  Pencil,
  MousePointer2,
  Eraser,
  Undo2,
  Plus,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Presentation as PresentationIcon,
  LayoutGrid,
  Maximize,
  Minimize,
  Square,
  BookOpen,
} from "lucide-react";
import type { LibraryItem, PresentationState, Stroke } from "@/lib/presentation";
import { decodeLiveMessage, encodeLiveMessage, type LiveDataMessage } from "./live-config";

const BLANK = "blank";
const PEN_COLORS = ["#ef4444", "#2563eb", "#16a34a", "#f59e0b", "#111827", "#ffffff"];

type Slides = Extract<PresentationState, { kind: "slides" }>;
type Video = Extract<PresentationState, { kind: "video" }>;

// ============================================================================
// Holat: bazadan olish + data xabarlari bilan sinxronlash
// ============================================================================

export function usePresentation(roomName: string, isTeacher: boolean) {
  const room = useRoomContext();
  const [state, setStateRaw] = useState<PresentationState | null>(null);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const stateRef = useRef<PresentationState | null>(null);
  // Ref darhol yangilanadi — ketma-ket bosishlarda eski holat ishlatilmasin
  const setState = useCallback((next: PresentationState | null) => {
    stateRef.current = next;
    setStateRaw(next);
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/live/presentation?room=${encodeURIComponent(roomName)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      let next: PresentationState | null = data.state ?? null;
      // O'ynayotgan video: saqlangan paytdan beri o'tgan vaqtni qo'shamiz (server soati bo'yicha)
      if (next?.kind === "video" && next.playing) {
        next = { ...next, position: next.position + Math.max(0, (data.serverNow - next.at) / 1000) };
      }
      setState(next);
      if (Array.isArray(data.library)) setLibrary(data.library);
    } catch {
      // tarmoq yo'q — keyingi xabarda qayta urinadi
    }
  }, [roomName, setState]);

  useEffect(() => {
    const t = setTimeout(fetchState, 0);
    return () => clearTimeout(t);
  }, [fetchState]);

  // Qayta ulanganda holat eskirgan bo'lishi mumkin
  useEffect(() => {
    if (!room) return;
    const onReconnected = () => fetchState();
    room.on(RoomEvent.Reconnected, onReconnected);
    return () => {
      room.off(RoomEvent.Reconnected, onReconnected);
    };
  }, [room, fetchState]);

  useEffect(() => {
    if (!room || isTeacher) return;
    const onData = (payload: Uint8Array, _p?: RemoteParticipant) => {
      const msg = decodeLiveMessage(payload);
      if (!msg || !msg.type.startsWith("PRESENTATION")) return;
      const cur = stateRef.current;
      switch (msg.type) {
        case "PRESENTATION_SYNC":
          if (msg.id === null) {
            setState(null);
            setPointer(null);
          } else fetchState();
          break;
        case "PRESENTATION_PAGE":
          if (cur?.kind === "slides" && cur.id === msg.id) {
            setState({ ...cur, page: msg.page });
            setPointer(null);
          } else fetchState();
          break;
        case "PRESENTATION_VIDEO":
          if (cur?.kind === "video" && cur.id === msg.id) {
            setState({ ...cur, playing: msg.playing, position: msg.position, at: Date.now() });
          } else fetchState();
          break;
        case "PRESENTATION_POINTER":
          setPointer(msg.visible ? { x: msg.x, y: msg.y } : null);
          break;
        case "PRESENTATION_STROKE":
          if (cur?.kind === "slides" && cur.id === msg.id) {
            const key = String(msg.page);
            const strokes = { ...(cur.strokes ?? {}) };
            strokes[key] = [...(strokes[key] ?? []), msg.stroke];
            setState({ ...cur, strokes });
          }
          break;
        case "PRESENTATION_UNDO":
        case "PRESENTATION_CLEAR":
          if (cur?.kind === "slides" && cur.id === msg.id) {
            const key = String(msg.page);
            const strokes = { ...(cur.strokes ?? {}) };
            strokes[key] = msg.type === "PRESENTATION_CLEAR" ? [] : (strokes[key] ?? []).slice(0, -1);
            setState({ ...cur, strokes });
          }
          break;
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, isTeacher, fetchState, setState]);

  const publish = useCallback(
    async (msg: LiveDataMessage, reliable = true) => {
      try {
        await room.localParticipant.publishData(encodeLiveMessage(msg), { reliable });
      } catch {
        // xona uzilgan bo'lsa — o'quvchilar qayta ulanganda holatni API'dan oladi
      }
    },
    [room]
  );

  const save = useCallback(
    async (next: PresentationState | null) => {
      const res = await fetch("/api/v1/live/presentation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: roomName, state: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Saqlab bo'lmadi");
      if (Array.isArray(data.library)) setLibrary(data.library);
      return data.state as PresentationState | null;
    },
    [roomName]
  );

  // ---------- Ustoz amallari ----------

  /** Yangi taqdimot ochish yoki sahifalar ro'yxatini o'zgartirish — avval saqlab, keyin xabar beramiz. */
  const open = useCallback(
    async (next: PresentationState | null) => {
      const saved = await save(next);
      setState(saved);
      setPointer(null);
      await publish({ type: "PRESENTATION_SYNC", id: saved?.id ?? null });
    },
    [save, publish, setState]
  );

  const goTo = useCallback(
    (page: number) => {
      const cur = stateRef.current;
      if (cur?.kind !== "slides") return;
      const p = Math.min(cur.slides.length - 1, Math.max(0, page));
      if (p === cur.page) return;
      const next = { ...cur, page: p };
      setState(next);
      setPointer(null);
      publish({ type: "PRESENTATION_PAGE", id: cur.id, page: p });
      save(next).catch(() => {});
    },
    [publish, save, setState]
  );

  const setVideo = useCallback(
    (playing: boolean, position: number, persist = true) => {
      const cur = stateRef.current;
      if (cur?.kind !== "video") return;
      const next: Video = { ...cur, playing, position, at: Date.now() };
      setState(next);
      publish({ type: "PRESENTATION_VIDEO", id: cur.id, playing, position });
      if (persist) save(next).catch(() => {});
    },
    [publish, save, setState]
  );

  // Chizmalar har chiziqda emas — 1,5 soniyada bir marta saqlanadi
  const strokeSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleStrokeSave = useCallback(() => {
    if (strokeSaveTimer.current) clearTimeout(strokeSaveTimer.current);
    strokeSaveTimer.current = setTimeout(() => {
      const cur = stateRef.current;
      if (cur) save(cur).catch(() => {});
    }, 1500);
  }, [save]);

  const addStroke = useCallback(
    (stroke: Stroke) => {
      const cur = stateRef.current;
      if (cur?.kind !== "slides") return;
      const key = String(cur.page);
      const strokes = { ...(cur.strokes ?? {}) };
      strokes[key] = [...(strokes[key] ?? []), stroke];
      setState({ ...cur, strokes });
      publish({ type: "PRESENTATION_STROKE", id: cur.id, page: cur.page, stroke });
      scheduleStrokeSave();
    },
    [publish, scheduleStrokeSave, setState]
  );

  const editStrokes = useCallback(
    (mode: "undo" | "clear") => {
      const cur = stateRef.current;
      if (cur?.kind !== "slides") return;
      const key = String(cur.page);
      const strokes = { ...(cur.strokes ?? {}) };
      strokes[key] = mode === "clear" ? [] : (strokes[key] ?? []).slice(0, -1);
      setState({ ...cur, strokes });
      publish({ type: mode === "clear" ? "PRESENTATION_CLEAR" : "PRESENTATION_UNDO", id: cur.id, page: cur.page });
      scheduleStrokeSave();
    },
    [publish, scheduleStrokeSave, setState]
  );

  const sendPointer = useCallback(
    (x: number, y: number, visible: boolean) => {
      const cur = stateRef.current;
      if (!cur) return;
      publish({ type: "PRESENTATION_POINTER", id: cur.id, x, y, visible }, false);
    },
    [publish]
  );

  return { state, library, pointer, open, goTo, setVideo, addStroke, editStrokes, sendPointer };
}

export type PresentationApi = ReturnType<typeof usePresentation>;

// ============================================================================
// Sahna: sahifalar yoki video
// ============================================================================

export function PresentationStage({ api, isTeacher }: { api: PresentationApi; isTeacher: boolean }) {
  const { state } = api;
  const [fullscreen, setFullscreen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrapRef.current?.requestFullscreen().catch(() => {});
  };

  if (!state) return null;
  return (
    <div ref={wrapRef} className="relative w-full h-full flex flex-col bg-neutral-950">
      <div className="absolute top-3 left-4 z-20 flex items-center gap-2 px-3 py-1 rounded-xl bg-black/70 backdrop-blur-md text-xs font-semibold text-white border border-white/10 max-w-[60%]">
        {state.kind === "video" ? <Film className="w-3.5 h-3.5 text-pink-400" /> : <PresentationIcon className="w-3.5 h-3.5 text-amber-400" />}
        <span className="truncate">{state.title}</span>
        {state.kind === "slides" && (
          <span className="text-white/60 shrink-0">
            {state.page + 1} / {state.slides.length}
          </span>
        )}
      </div>
      <button
        type="button"
        onClick={toggleFullscreen}
        className="absolute top-3 right-4 z-20 p-2 rounded-xl bg-black/70 hover:bg-black text-white border border-white/10 cursor-pointer"
        title={fullscreen ? "To'liq ekrandan chiqish" : "To'liq ekran"}
      >
        {fullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
      </button>
      {state.kind === "slides" ? (
        <SlidesView api={api} slides={state} isTeacher={isTeacher} />
      ) : (
        <VideoView api={api} video={state} isTeacher={isTeacher} />
      )}
    </div>
  );
}

/** Konteyner ichiga berilgan nisbatda sig'adigan eng katta to'rtburchak. */
function useFittedBox(ratio: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      const w = Math.min(width, height * ratio);
      setBox({ w, h: w / ratio });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ratio]);
  return { ref, box };
}

function SlidesView({ api, slides, isTeacher }: { api: PresentationApi; slides: Slides; isTeacher: boolean }) {
  const src = slides.slides[slides.page];
  const [ratio, setRatio] = useState(16 / 9);
  const { ref, box } = useFittedBox(ratio);
  const [tool, setTool] = useState<"none" | "pointer" | "pen">("none");
  const [color, setColor] = useState(PEN_COLORS[0]);
  const [showGrid, setShowGrid] = useState(false);
  const strokes = slides.strokes?.[String(slides.page)] ?? [];

  // Klaviatura: ← → bilan sahifa almashtirish (faqat ustoz)
  useEffect(() => {
    if (!isTeacher) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /input|textarea|select/i.test(target.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        api.goTo(slides.page + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        api.goTo(slides.page - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api, isTeacher, slides.page]);

  // Keyingi sahifani oldindan yuklab qo'yamiz — almashganda kutilmasin
  useEffect(() => {
    const next = slides.slides[slides.page + 1];
    if (next && next !== BLANK) {
      const img = new Image();
      img.src = next;
    }
  }, [slides.page, slides.slides]);

  const addBlankPage = () => {
    const nextSlides = [...slides.slides];
    nextSlides.splice(slides.page + 1, 0, BLANK);
    api.open({ ...slides, slides: nextSlides, page: slides.page + 1 }).catch(() => {});
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div ref={ref} className="relative flex-1 min-h-0 flex items-center justify-center p-3">
        {box.w > 0 && (
          <div className="relative shadow-2xl rounded-lg overflow-hidden" style={{ width: box.w - 24, height: (box.w - 24) / ratio }}>
            {src === BLANK ? (
              <div className="absolute inset-0 bg-white" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- yuklangan sahifa, optimizatsiya kerak emas
              <img
                src={src}
                alt={`${slides.page + 1}-sahifa`}
                className="absolute inset-0 w-full h-full object-contain bg-white select-none"
                draggable={false}
                onLoad={(e) => {
                  const { naturalWidth, naturalHeight } = e.currentTarget;
                  if (naturalWidth && naturalHeight) setRatio(naturalWidth / naturalHeight);
                }}
              />
            )}
            <StrokeCanvas
              strokes={strokes}
              drawing={isTeacher && tool === "pen"}
              pointing={isTeacher && tool === "pointer"}
              color={color}
              onStroke={api.addStroke}
              onPointer={api.sendPointer}
            />
            {api.pointer && !isTeacher && (
              <span
                className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full bg-red-500 ring-4 ring-red-500/30 shadow-lg pointer-events-none transition-all duration-75"
                style={{ left: `${api.pointer.x * 100}%`, top: `${api.pointer.y * 100}%` }}
              />
            )}
          </div>
        )}
      </div>

      {isTeacher && showGrid && (
        <div className="absolute inset-x-3 bottom-16 z-20 max-h-48 overflow-y-auto p-2 rounded-2xl bg-neutral-900/95 border border-white/10 grid grid-cols-6 lg:grid-cols-10 gap-2">
          {slides.slides.map((s, i) => (
            <button
              key={`${s}-${i}`}
              type="button"
              onClick={() => {
                api.goTo(i);
                setShowGrid(false);
              }}
              className={`relative aspect-video rounded-md overflow-hidden border-2 cursor-pointer ${
                i === slides.page ? "border-amber-400" : "border-transparent hover:border-white/40"
              }`}
            >
              {s === BLANK ? (
                <div className="w-full h-full bg-white" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- kichik ko'rinish
                <img src={s} alt="" className="w-full h-full object-cover bg-white" loading="lazy" />
              )}
              <span className="absolute bottom-0.5 right-1 text-[10px] font-bold text-white drop-shadow">{i + 1}</span>
            </button>
          ))}
        </div>
      )}

      {isTeacher && (
        <div className="flex items-center justify-center gap-1.5 px-3 pb-3 flex-wrap">
          <ToolButton title="Oldingi sahifa (←)" onClick={() => api.goTo(slides.page - 1)} disabled={slides.page === 0}>
            <ChevronLeft className="w-4 h-4" />
          </ToolButton>
          <span className="px-2 text-xs font-mono font-bold text-white/80 min-w-[56px] text-center">
            {slides.page + 1} / {slides.slides.length}
          </span>
          <ToolButton
            title="Keyingi sahifa (→)"
            onClick={() => api.goTo(slides.page + 1)}
            disabled={slides.page >= slides.slides.length - 1}
          >
            <ChevronRight className="w-4 h-4" />
          </ToolButton>
          <ToolButton title="Barcha sahifalar" active={showGrid} onClick={() => setShowGrid((v) => !v)}>
            <LayoutGrid className="w-4 h-4" />
          </ToolButton>
          <div className="w-px h-6 bg-white/15 mx-1" />
          <ToolButton
            title="Ko'rsatkich — o'quvchilar qizil nuqtani ko'radi"
            active={tool === "pointer"}
            onClick={() => setTool((t) => (t === "pointer" ? "none" : "pointer"))}
          >
            <MousePointer2 className="w-4 h-4" />
          </ToolButton>
          <ToolButton title="Qalam — sahifa ustiga chizish" active={tool === "pen"} onClick={() => setTool((t) => (t === "pen" ? "none" : "pen"))}>
            <Pencil className="w-4 h-4" />
          </ToolButton>
          {tool === "pen" &&
            PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                title="Rang"
                className={`w-6 h-6 rounded-full border-2 cursor-pointer ${color === c ? "border-white scale-110" : "border-white/20"}`}
                style={{ background: c }}
              />
            ))}
          <ToolButton title="Oxirgi chizmani bekor qilish" onClick={() => api.editStrokes("undo")} disabled={strokes.length === 0}>
            <Undo2 className="w-4 h-4" />
          </ToolButton>
          <ToolButton title="Sahifadagi chizmalarni tozalash" onClick={() => api.editStrokes("clear")} disabled={strokes.length === 0}>
            <Eraser className="w-4 h-4" />
          </ToolButton>
          <ToolButton title="Keyinidan bo'sh doska sahifasi qo'shish" onClick={addBlankPage}>
            <Plus className="w-4 h-4" />
          </ToolButton>
        </div>
      )}
    </div>
  );
}

function ToolButton({
  children,
  onClick,
  title,
  active,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={disabled}
      className={`p-2 rounded-xl transition-all cursor-pointer disabled:opacity-30 disabled:cursor-default ${
        active ? "bg-amber-400 text-amber-950" : "bg-white/10 hover:bg-white/20 text-white"
      }`}
    >
      {children}
    </button>
  );
}

/** Chizmalar qatlami: ko'rsatadi, ustoz uchun chizish va ko'rsatkichni ham boshqaradi. */
function StrokeCanvas({
  strokes,
  drawing,
  pointing,
  color,
  onStroke,
  onPointer,
}: {
  strokes: Stroke[];
  drawing: boolean;
  pointing: boolean;
  color: string;
  onStroke: (s: Stroke) => void;
  onPointer: (x: number, y: number, visible: boolean) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const current = useRef<number[] | null>(null);
  const lastPointerSent = useRef(0);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { width, height } = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const all = current.current ? [...strokes, { c: color, w: 0.004, p: current.current }] : strokes;
    for (const s of all) {
      if (s.p.length < 2) continue;
      ctx.strokeStyle = s.c;
      ctx.lineWidth = Math.max(1.5, s.w * width);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(s.p[0] * width, s.p[1] * height);
      for (let i = 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i] * width, s.p[i + 1] * height);
      if (s.p.length === 2) ctx.lineTo(s.p[0] * width + 0.1, s.p[1] * height);
      ctx.stroke();
    }
  }, [strokes, color]);

  useEffect(() => {
    redraw();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(redraw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [redraw]);

  const pos = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };

  const interactive = drawing || pointing;

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 w-full h-full ${interactive ? "cursor-crosshair" : "pointer-events-none"}`}
      style={{ touchAction: interactive ? "none" : "auto" }}
      onPointerDown={(e) => {
        if (!drawing) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        current.current = pos(e);
        redraw();
      }}
      onPointerMove={(e) => {
        const [x, y] = pos(e);
        if (pointing) {
          // Ko'rsatkich: soniyasiga ~20 marta
          const now = Date.now();
          if (now - lastPointerSent.current > 50) {
            lastPointerSent.current = now;
            onPointer(x, y, true);
          }
          return;
        }
        if (!drawing || !current.current) return;
        const pts = current.current;
        const dx = x - pts[pts.length - 2];
        const dy = y - pts[pts.length - 1];
        // Juda yaqin nuqtalarni tashlab ketamiz — xabar hajmi kichik bo'lsin
        if (dx * dx + dy * dy < 0.000004 || pts.length >= 1200) return;
        pts.push(x, y);
        redraw();
      }}
      onPointerUp={() => {
        if (!drawing || !current.current) return;
        const p = current.current.map((v) => Math.round(v * 10000) / 10000);
        current.current = null;
        onStroke({ c: color, w: 0.004, p });
      }}
      onPointerLeave={() => {
        if (pointing) onPointer(0, 0, false);
      }}
    />
  );
}

function VideoView({ api, video, isTeacher }: { api: PresentationApi; video: Video; isTeacher: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(video.duration ?? 0);
  const applying = useRef(false);

  // O'quvchi: ustoz holatiga moslashish (1 soniyadan ko'p farq bo'lsa — sakraymiz)
  useEffect(() => {
    if (isTeacher) return;
    const el = ref.current;
    if (!el) return;
    const target = video.position + (video.playing ? Math.max(0, (Date.now() - video.at) / 1000) : 0);
    if (Math.abs(el.currentTime - target) > 1) el.currentTime = target;
    if (video.playing && el.paused) {
      el.play()
        .then(() => setNeedsTap(false))
        .catch(() => setNeedsTap(true));
    } else if (!video.playing && !el.paused) {
      el.pause();
    }
  }, [video, isTeacher]);

  // Ustoz: o'ynayotganda har 5 soniyada joriy joyni yuboradi — o'quvchilar adashmasin
  useEffect(() => {
    if (!isTeacher || !video.playing) return;
    const id = setInterval(() => {
      const el = ref.current;
      if (el && !el.paused) api.setVideo(true, el.currentTime, false);
    }, 5000);
    return () => clearInterval(id);
  }, [isTeacher, video.playing, api]);

  // Ustoz sahifani yangilasa — saqlangan joydan davom etadi
  useEffect(() => {
    if (!isTeacher) return;
    const el = ref.current;
    if (!el) return;
    applying.current = true;
    const target = video.position + (video.playing ? Math.max(0, (Date.now() - video.at) / 1000) : 0);
    if (Math.abs(el.currentTime - target) > 1) el.currentTime = target;
    applying.current = false;
    // faqat birinchi yuklanishda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.id]);

  const togglePlay = () => {
    const el = ref.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      api.setVideo(true, el.currentTime);
    } else {
      el.pause();
      api.setVideo(false, el.currentTime);
    }
  };

  const seek = (t: number) => {
    const el = ref.current;
    if (!el) return;
    const next = Math.min(Math.max(0, t), el.duration || t);
    el.currentTime = next;
    api.setVideo(!el.paused, next);
  };

  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  };

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div className="relative flex-1 min-h-0 flex items-center justify-center p-3">
        <video
          ref={ref}
          src={video.url}
          className="max-w-full max-h-full rounded-lg bg-black"
          playsInline
          preload="auto"
          controls={false}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onEnded={() => isTeacher && api.setVideo(false, ref.current?.duration ?? 0)}
          onClick={isTeacher ? togglePlay : undefined}
        />
        {needsTap && !isTeacher && (
          <button
            type="button"
            onClick={() => {
              ref.current?.play().then(() => setNeedsTap(false)).catch(() => {});
            }}
            className="absolute inset-0 flex items-center justify-center bg-black/50 cursor-pointer"
          >
            <span className="flex items-center gap-2 px-5 py-3 rounded-2xl bg-white text-neutral-900 text-sm font-bold">
              <Play className="w-4 h-4" /> Videoni ko&apos;rish uchun bosing
            </span>
          </button>
        )}
        {!isTeacher && !video.playing && !needsTap && (
          <span className="absolute bottom-6 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-xl bg-black/70 text-white text-xs font-semibold flex items-center gap-1.5">
            <Pause className="w-3.5 h-3.5" /> Ustoz videoni to&apos;xtatdi
          </span>
        )}
      </div>

      {isTeacher ? (
        <div className="flex items-center gap-2 px-4 pb-3">
          <ToolButton title="10 soniya orqaga" onClick={() => seek((ref.current?.currentTime ?? 0) - 10)}>
            <RotateCcw className="w-4 h-4" />
          </ToolButton>
          <button
            type="button"
            onClick={togglePlay}
            className="p-2.5 rounded-xl bg-white text-neutral-900 cursor-pointer"
            title={video.playing ? "To'xtatish (hammada)" : "Davom ettirish (hammada)"}
          >
            {video.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <ToolButton title="10 soniya oldinga" onClick={() => seek((ref.current?.currentTime ?? 0) + 10)}>
            <RotateCw className="w-4 h-4" />
          </ToolButton>
          <span className="text-xs font-mono text-white/80 w-12 text-right">{fmt(time)}</span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.5}
            value={Math.min(time, duration || 0)}
            onChange={(e) => setTime(Number(e.target.value))}
            onMouseUp={(e) => seek(Number((e.target as HTMLInputElement).value))}
            onTouchEnd={(e) => seek(Number((e.target as HTMLInputElement).value))}
            onKeyUp={(e) => seek(Number((e.target as HTMLInputElement).value))}
            className="flex-1 accent-amber-400"
            aria-label="Video joyi"
          />
          <span className="text-xs font-mono text-white/60 w-12">{fmt(duration)}</span>
        </div>
      ) : (
        <div className="px-4 pb-3">
          <div className="h-1 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full bg-amber-400" style={{ width: duration ? `${(time / duration) * 100}%` : "0%" }} />
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Yuklash oynasi: PDF / rasmlar / video / bo'sh doska + oldingi taqdimotlar
// ============================================================================

async function uploadFile(roomName: string, blob: Blob, name: string): Promise<string> {
  const form = new FormData();
  form.set("room", roomName);
  form.set("file", blob, name);
  const res = await fetch("/api/v1/live/presentation/upload", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Yuklab bo'lmadi");
  return data.url as string;
}

/** PDF sahifalarini brauzerning o'zida rasmga aylantiradi (server kutubxonasiz). */
async function pdfToImages(file: File, onProgress: (done: number, total: number) => void): Promise<Blob[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  if (doc.numPages > 300) throw new Error("PDF 300 sahifadan oshmasligi kerak");
  const blobs: Blob[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2.5, 1600 / base.width) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Brauzer PDF'ni chiza olmadi");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) throw new Error("Sahifani rasmga aylantirib bo'lmadi");
    blobs.push(blob);
    onProgress(i, doc.numPages);
  }
  return blobs;
}

/** Bir vaqtda 3 tadan yuklaydi. */
async function uploadAll(roomName: string, blobs: Blob[], onProgress: (done: number) => void): Promise<string[]> {
  const urls: string[] = new Array(blobs.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < blobs.length) {
      const i = next++;
      urls[i] = await uploadFile(roomName, blobs[i], `page-${i + 1}.jpg`);
      onProgress(++done);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return urls;
}

interface LibraryLiveItem {
  id: string;
  title: string;
  type: string;
  course: string;
  ownCourse: boolean;
  kind: "pdf" | "video" | "image";
  ready: boolean;
  pages: string[];
  video: string | null;
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function PresentationLauncher({
  api,
  roomName,
  onClose,
}: {
  api: PresentationApi;
  roomName: string;
  onClose: () => void;
}) {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [libItems, setLibItems] = useState<LibraryLiveItem[] | null>(null);
  const [libQuery, setLibQuery] = useState("");

  // Kutubxona materiallari (shu guruh kursi birinchi)
  useEffect(() => {
    let alive = true;
    fetch(`/api/v1/live/library?room=${encodeURIComponent(roomName)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => alive && setLibItems(Array.isArray(data) ? data : []))
      .catch(() => alive && setLibItems([]));
    return () => {
      alive = false;
    };
  }, [roomName]);

  /** Kutubxonadagi kitob/videoni ochish: birinchi marta tayyorlanadi, keyin darhol ochiladi. */
  const openFromLibrary = async (item: LibraryLiveItem) => {
    setError(null);
    const id = `lib-${item.id}`;
    try {
      if (item.kind === "video") {
        setProgress(item.video ? "Ochilmoqda..." : "Video serverga ko'chirilmoqda (birinchi marta biroz vaqt oladi)...");
        const res = await fetch(`/api/v1/live/library/${item.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "import_video" }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Videoni ochib bo'lmadi");
        await api.open({ kind: "video", id, title: item.title, url: data.video, playing: false, position: 0, at: 0 });
      } else {
        let pages = item.pages;
        if (pages.length === 0) {
          setProgress("Kitob yuklab olinmoqda...");
          const res = await fetch(`/api/v1/live/library/${item.id}`);
          if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            throw new Error(data.error || "Kitobni yuklab bo'lmadi");
          }
          const blob = await res.blob();
          let blobs: Blob[];
          if (blob.type.startsWith("image/")) {
            blobs = [blob];
          } else {
            const file = new File([blob], `${item.title}.pdf`, { type: "application/pdf" });
            blobs = await pdfToImages(file, (d, t) => setProgress(`Sahifalar tayyorlanmoqda: ${d} / ${t}`));
          }
          pages = await uploadAll(roomName, blobs, (d) => setProgress(`Yuklanmoqda: ${d} / ${blobs.length}`));
          // Keyingi safar (boshqa guruhda ham) darhol ochilishi uchun eslab qolamiz
          await fetch(`/api/v1/live/library/${item.id}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "cache_pages", pages }),
          }).catch(() => {});
        }
        setProgress("Ochilmoqda...");
        await api.open({ kind: "slides", id, title: item.title, slides: pages, page: 0 });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xatolik yuz berdi");
    } finally {
      setProgress(null);
    }
  };

  const filteredLib = (libItems ?? []).filter((i) =>
    `${i.title} ${i.course}`.toLowerCase().includes(libQuery.trim().toLowerCase())
  );

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const list = Array.from(files);
    const first = list[0];
    const title = first.name.replace(/\.[^.]+$/, "").slice(0, 120);
    try {
      if (/\.(pptx?|key|docx?|odp)$/i.test(first.name)) {
        throw new Error(
          "PowerPoint/Word faylini avval PDF qilib saqlang (Fayl → Saqlash → PDF) va PDF'ni yuklang — shunda hamma qurilmada bir xil ko'rinadi."
        );
      }
      if (first.type === "application/pdf" || /\.pdf$/i.test(first.name)) {
        setProgress("PDF sahifalari tayyorlanmoqda...");
        const blobs = await pdfToImages(first, (d, t) => setProgress(`Sahifalar tayyorlanmoqda: ${d} / ${t}`));
        const urls = await uploadAll(roomName, blobs, (d) => setProgress(`Yuklanmoqda: ${d} / ${blobs.length}`));
        setProgress("Ochilmoqda...");
        await api.open({ kind: "slides", id: newId(), title, slides: urls, page: 0 });
      } else if (first.type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(first.name)) {
        if (/\.mov$/i.test(first.name) && first.type !== "video/mp4") {
          throw new Error("MOV formati barcha telefonlarda ochilmaydi — videoni MP4 formatida yuklang.");
        }
        setProgress(`Video yuklanmoqda (${Math.round(first.size / 1024 / 1024)} MB)...`);
        const url = await uploadVideoWithProgress(roomName, first, (pct) => setProgress(`Video yuklanmoqda: ${pct}%`));
        setProgress("Ochilmoqda...");
        await api.open({ kind: "video", id: newId(), title, url, playing: false, position: 0, at: 0 });
      } else {
        const images = list.filter((f) => f.type.startsWith("image/"));
        if (images.length === 0) throw new Error("Faqat PDF, rasm (JPG, PNG, WEBP) yoki video (MP4, WEBM) yuklash mumkin");
        images.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const urls = await uploadAll(roomName, images, (d) => setProgress(`Yuklanmoqda: ${d} / ${images.length}`));
        setProgress("Ochilmoqda...");
        await api.open({ kind: "slides", id: newId(), title, slides: urls, page: 0 });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xatolik yuz berdi");
    } finally {
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const openLibraryItem = async (item: LibraryItem) => {
    setError(null);
    setProgress("Ochilmoqda...");
    try {
      if (item.kind === "slides" && item.slides) {
        await api.open({ kind: "slides", id: item.id, title: item.title, slides: item.slides, page: 0 });
      } else if (item.kind === "video" && item.url) {
        await api.open({ kind: "video", id: item.id, title: item.title, url: item.url, playing: false, position: 0, at: 0 });
      }
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xatolik");
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl bg-neutral-900 border border-white/10 shadow-2xl p-5 space-y-4 text-white max-h-full overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <PresentationIcon className="w-5 h-5 text-amber-400" /> Taqdimot
            </h3>
            <p className="text-xs text-white/60 mt-0.5">
              Fayl hamma o&apos;quvchilarning ekranida ochiladi. Sahifani va videoni siz boshqarasiz.
            </p>
          </div>
          <button onClick={onClose} disabled={busy} aria-label="Yopish" className="text-white/60 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="w-full flex flex-col items-center gap-2 p-6 rounded-2xl border-2 border-dashed border-white/20 hover:border-amber-400 hover:bg-white/5 transition-colors cursor-pointer disabled:cursor-wait"
        >
          {busy ? <Loader2 className="w-8 h-8 animate-spin text-amber-400" /> : <Upload className="w-8 h-8 text-amber-400" />}
          <span className="text-sm font-semibold">{progress ?? "Fayl tanlash"}</span>
          {!busy && (
            <span className="text-xs text-white/50 text-center">
              PDF (taqdimot, darslik) · bir nechta rasm · video (MP4, 500 MB gacha)
            </span>
          )}
        </button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          multiple
          accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,video/mp4,video/webm,.pptx,.ppt,.docx,.doc"
          onChange={(e) => handleFiles(e.target.files)}
        />

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            api
              .open({ kind: "slides", id: newId(), title: "Doska", slides: [BLANK], page: 0 })
              .then(onClose)
              .catch((e) => setError(e instanceof Error ? e.message : "Xatolik"))
          }
          className="w-full flex items-center gap-3 p-3 rounded-xl bg-white/5 hover:bg-white/10 text-left cursor-pointer"
        >
          <Square className="w-5 h-5 text-sky-400" />
          <span>
            <span className="block text-sm font-semibold">Bo&apos;sh doska</span>
            <span className="block text-xs text-white/50">Qalam bilan yozib tushuntirish uchun oq sahifa</span>
          </span>
        </button>

        {error && <p className="p-3 rounded-xl bg-red-500/15 text-red-300 text-xs">{error}</p>}

        {/* Kutubxonadan kitob yoki video */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-white/70 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" /> Kutubxonadan
            </h4>
            {libItems && libItems.length > 4 && (
              <input
                value={libQuery}
                onChange={(e) => setLibQuery(e.target.value)}
                placeholder="Qidirish..."
                className="h-8 px-3 rounded-lg bg-white/10 border border-white/10 text-xs text-white placeholder-white/40 outline-none focus:border-amber-400"
              />
            )}
          </div>
          {libItems === null ? (
            <div className="py-3 flex justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-white/50" />
            </div>
          ) : filteredLib.length === 0 ? (
            <p className="text-xs text-white/40">Kutubxonada mos material yo&apos;q</p>
          ) : (
            <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {filteredLib.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openFromLibrary(item)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-left cursor-pointer disabled:cursor-wait"
                  >
                    {item.kind === "video" ? (
                      <Film className="w-4 h-4 text-pink-400 shrink-0" />
                    ) : (
                      <BookOpen className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <span className="flex-1 min-w-0">
                      <span className="block truncate text-sm">{item.title}</span>
                      <span className="block truncate text-[11px] text-white/40">
                        {item.course}
                        {item.ownCourse && " · shu guruh kursi"}
                      </span>
                    </span>
                    <span className="text-[11px] text-white/40 shrink-0">
                      {item.pages.length > 0 ? `${item.pages.length} sahifa` : item.video ? "tayyor" : "ochish"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {api.library.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-white/70">Oldingi taqdimotlar</h4>
            <ul className="space-y-1.5">
              {api.library.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openLibraryItem(item)}
                    className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-left cursor-pointer"
                  >
                    {item.kind === "video" ? <Film className="w-4 h-4 text-pink-400" /> : <FileText className="w-4 h-4 text-amber-400" />}
                    <span className="flex-1 min-w-0 truncate text-sm">{item.title}</span>
                    <span className="text-[11px] text-white/40 shrink-0">
                      {item.kind === "slides" ? `${item.slides?.length ?? 0} sahifa` : "video"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** Katta video uchun yuklash foizini ko'rsatish (fetch buni bermaydi). */
function uploadVideoWithProgress(roomName: string, file: File, onProgress: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.set("room", roomName);
    form.set("file", file, file.name);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/v1/live/presentation/upload");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(data.url);
        else reject(new Error(data.error || "Yuklab bo'lmadi"));
      } catch {
        reject(new Error("Yuklab bo'lmadi"));
      }
    };
    xhr.onerror = () => reject(new Error("Tarmoq xatosi — qayta urinib ko'ring"));
    xhr.send(form);
  });
}
