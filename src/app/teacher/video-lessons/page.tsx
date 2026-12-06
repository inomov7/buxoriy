"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { 
  Video, 
  Play, 
  Plus, 
  Users, 
  Clock, 
  Calendar, 
  CheckCircle2,
  Mic,
  Camera,
  Loader2
} from "lucide-react";

interface VideoLessonItem {
  id: string;
  title: string;
  groupName: string;
  status: "LIVE" | "SCHEDULED" | "RECORDED";
  time: string;
  duration: string;
  participantsCount: number;
}

interface RecordingItem {
  id: string;
  videoRoomId: string;
  groupName: string;
  courseName: string | null;
  status: "RECORDING" | "PROCESSING" | "READY" | "FAILED";
  startedAt: string;
  duration: number | null;
  size: number | null;
}

const RECORDING_STATUS: Record<RecordingItem["status"], { label: string; className: string }> = {
  RECORDING: { label: "Yozilmoqda", className: "bg-red-500/10 text-red-600 dark:text-red-400" },
  PROCESSING: { label: "Tayyorlanmoqda", className: "bg-amber-500/10 text-amber-700 dark:text-amber-400" },
  READY: { label: "Tayyor", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  FAILED: { label: "Yozilmadi", className: "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]" },
};

function formatDuration(seconds: number | null) {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h > 0 ? `${h} soat ${m} daq` : `${Math.max(1, m)} daq`;
}

function formatSize(bytes: number | null) {
  if (!bytes) return "";
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

const playHref = (id: string) => `/api/v1/teacher/recordings/${id}/play`;

export default function VideoLessonsPage() {
  const [lessons, setLessons] = useState<VideoLessonItem[]>([]);
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [recordingEnabled, setRecordingEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [showStartModal, setShowStartModal] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState("ENG-IELTS-INTENSIVE");
  const [customRoom, setCustomRoom] = useState("");
  const [groups, setGroups] = useState<{ id: string; name: string; course?: string }[]>([]);

  useEffect(() => {
    fetch("/api/v1/teacher/video-rooms")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setLessons(data);
        }
      })
      .catch((err) => console.error("Fetch video rooms error:", err))
      .finally(() => setLoading(false));

    fetch("/api/v1/teacher/recordings")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.recordings)) setRecordings(data.recordings);
        if (typeof data?.enabled === "boolean") setRecordingEnabled(data.enabled);
      })
      .catch((err) => console.error("Fetch recordings error:", err));

    fetch("/api/v1/teacher/groups")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setGroups(data);
          setSelectedRoom(data[0].name);
        }
      })
      .catch((err) => console.error("Fetch groups error:", err));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Video Darslar (LiveKit)
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Onlayn jonli efirlar, ekran namoyishi va dars yozuvlari
          </p>
        </div>

        <button
          onClick={() => setShowStartModal(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer w-fit"
        >
          <Video className="w-4 h-4" />
          Yangi Live efir boshlash
        </button>
      </div>

      {/* Start Live Stream Modal */}
      {showStartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-6 animate-scale-up">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
                  <Video className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[hsl(var(--foreground))]">
                    Jonli Efir Boshlash
                  </h3>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    Qaysi guruh uchun efir ochmoqchisiz?
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowStartModal(false)}
                className="p-1 rounded-lg hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--foreground))] mb-1.5">
                  Guruhni tanlang:
                </label>
                <select
                  value={selectedRoom}
                  onChange={(e) => setSelectedRoom(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-medium text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name} ({g.course || "Kurs"})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[hsl(var(--foreground))] mb-1.5">
                  Yoki o&apos;zingiz xona nomini yozing:
                </label>
                <input
                  type="text"
                  value={customRoom}
                  onChange={(e) => setCustomRoom(e.target.value)}
                  placeholder="Masalan: Maxsus_Dars_01"
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => setShowStartModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))] cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                onClick={() => {
                  const target = customRoom.trim() || selectedRoom || groups[0]?.name || "Guruh_Jonli_Dars";
                  setShowStartModal(false);
                  window.location.href = `/teacher/live/${encodeURIComponent(target)}`;
                }}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 hover:opacity-90 text-white text-xs font-bold shadow-md cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Efirga kirish</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {lessons.map((lesson) => {
          // Shu xonaning eng so'nggi yozuvi (ro'yxat yangidan eskiga tartiblangan)
          const recording = recordings.find((r) => r.videoRoomId === lesson.id && r.status !== "FAILED");
          return (
          <div
            key={lesson.id}
            className={`p-6 rounded-2xl border transition-all flex flex-col justify-between space-y-4 ${
              lesson.status === "LIVE"
                ? "border-red-500/40 bg-red-50/10 dark:bg-red-950/10 shadow-md ring-1 ring-red-500/30"
                : "border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm"
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs px-2.5 py-0.5 rounded-lg bg-[hsl(var(--muted))] font-bold text-[hsl(var(--foreground))]">
                  {lesson.groupName}
                </span>

                {lesson.status === "LIVE" ? (
                  <span className="flex items-center gap-1.5 text-xs px-2.5 py-0.5 rounded-full font-bold bg-red-500 text-white animate-pulse">
                    <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                    Jonli efir
                  </span>
                ) : lesson.status === "SCHEDULED" ? (
                  <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400">
                    Rejalashtirilgan
                  </span>
                ) : (
                  <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-muted text-muted-foreground">
                    {recording?.status === "READY" ? "Yozuv mavjud" : "Yakunlangan"}
                  </span>
                )}
              </div>

              <h3 className="font-bold text-base text-[hsl(var(--foreground))]">
                {lesson.title}
              </h3>
            </div>

            <div className="space-y-3 pt-2 border-t border-[hsl(var(--border))] text-xs text-[hsl(var(--muted-foreground))]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Vaqti:
                </span>
                <span className="font-medium text-[hsl(var(--foreground))]">{lesson.time}</span>
              </div>

              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" />
                  Ishtirokchilar:
                </span>
                <span className="font-bold text-[hsl(var(--foreground))]">
                  {lesson.participantsCount} nafar
                </span>
              </div>

              {lesson.status === "LIVE" ? (
                <Link
                  href={`/teacher/live/${encodeURIComponent(lesson.groupName)}`}
                  className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Efirga ulanish
                </Link>
              ) : lesson.status === "RECORDED" ? (
                recording?.status === "READY" ? (
                  <a
                    href={playHref(recording.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] font-medium text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Yozuvni ko&apos;rish
                  </a>
                ) : (
                  <div className="w-full py-2 rounded-xl border border-dashed border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] font-medium text-xs flex items-center justify-center gap-2">
                    {recording ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    {recording ? "Yozuv tayyorlanmoqda" : "Yozuv yo'q"}
                  </div>
                )
              ) : (
                <Link
                  href={`/teacher/live/${encodeURIComponent(lesson.groupName)}`}
                  className="w-full py-2 rounded-xl gradient-primary text-white font-medium text-xs flex items-center justify-center gap-2 transition-opacity cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" />
                  Efirni boshlash
                </Link>
              )}
            </div>
          </div>
          );
        })}
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-bold text-[hsl(var(--foreground))]">Dars yozuvlari</h2>
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            Jonli darslar avtomatik yoziladi — darsni o&apos;tkazib yuborgan o&apos;quvchilar ilovada qayta ko&apos;ra oladi
          </p>
        </div>

        {!recordingEnabled && (
          <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 text-xs text-[hsl(var(--foreground))]">
            Avtomatik yozib olish o&apos;chiq: serverda yozuvlar xotirasi (RECORDING_S3_* sozlamalari) kiritilmagan.
          </div>
        )}

        {recordings.length === 0 ? (
          <div className="p-6 rounded-2xl border border-dashed border-[hsl(var(--border))] text-center text-sm text-[hsl(var(--muted-foreground))]">
            Hozircha yozuvlar yo&apos;q
          </div>
        ) : (
          <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] divide-y divide-[hsl(var(--border))]">
            {recordings.map((r) => {
              const status = RECORDING_STATUS[r.status];
              return (
                <div key={r.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-4">
                  <div className="w-10 h-10 shrink-0 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
                    <Video className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm text-[hsl(var(--foreground))] truncate">
                      {r.groupName}
                      {r.courseName ? ` · ${r.courseName}` : ""}
                    </p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] flex items-center gap-3 flex-wrap">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(r.startedAt).toLocaleString("uz-UZ", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {formatDuration(r.duration)}
                      </span>
                      {r.size ? <span>{formatSize(r.size)}</span> : null}
                    </p>
                  </div>
                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold w-fit ${status.className}`}>
                    {status.label}
                  </span>
                  {r.status === "READY" && (
                    <a
                      href={playHref(r.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-xl gradient-primary text-white font-medium text-xs flex items-center justify-center gap-1.5 w-fit"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Yozuvni ko&apos;rish
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
