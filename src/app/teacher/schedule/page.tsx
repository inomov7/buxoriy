"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { 
  Clock, 
  DoorOpen, 
  Users, 
  Video, 
  Loader2,
  CalendarDays,
} from "lucide-react";

interface ScheduleSlot {
  id: string;
  day: string;
  time: string;
  groupName: string;
  courseName: string;
  room: string;
  studentsCount: number;
  isToday?: boolean;
  isLiveNow?: boolean;
  /** Jadval o‘zgarishi (bekor, ko‘chirish, o‘rinbosarlik) */
  note?: string;
  kind?: "CANCEL" | "MOVE" | "SUBSTITUTE";
}

const weekDays = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];

export default function SchedulePage() {
  const [selectedDay, setSelectedDay] = useState("Dushanba");
  const [slots, setSlots] = useState<ScheduleSlot[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/v1/teacher/schedule")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setSlots(data);
          // Auto-select today if there are slots
          const todaySlot = data.find((s) => s.isToday);
          if (todaySlot) {
            setSelectedDay(todaySlot.day);
          }
        }
      })
      .catch((err) => console.error("Error fetching schedule:", err))
      .finally(() => setLoading(false));
  }, []);

  const dayLessons = slots.filter((s) => s.day === selectedDay);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Dars Jadvali
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Haftalik darslar jadvali, xonalar va Live video darslarni boshlash (PostgreSQL)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-primary" />
          <span className="text-xs font-semibold text-[hsl(var(--muted-foreground))]">
            Haqiqiy dars jadvallari
          </span>
        </div>
      </div>

      {/* Weekdays Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {weekDays.map((day) => {
          const count = slots.filter((s) => s.day === day).length;
          const isSelected = selectedDay === day;
          return (
            <button
              key={day}
              onClick={() => setSelectedDay(day)}
              className={`px-4 py-3 rounded-2xl flex flex-col items-center gap-1 min-w-[110px] transition-all cursor-pointer ${
                isSelected
                  ? "gradient-primary text-white shadow-md shadow-blue-500/20"
                  : "bg-[hsl(var(--card))] border border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              }`}
            >
              <span className="text-xs font-semibold">{day}</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                isSelected ? "bg-white/20 text-white" : "bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
              }`}>
                {count} ta dars
              </span>
            </button>
          );
        })}
      </div>

      {/* Day's Lessons List */}
      <div className="space-y-4">
        {loading ? (
          <div className="flex flex-col items-center justify-center p-12 bg-card rounded-2xl border border-border">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <p className="text-xs text-muted-foreground mt-2">Dars jadvali yuklanmoqda...</p>
          </div>
        ) : dayLessons.length === 0 ? (
          <div className="p-12 text-center rounded-2xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))] text-sm">
            Ushbu kunda darslar rejalashtirilmagan.
          </div>
        ) : (
          dayLessons.map((lesson) => (
            <div
              key={lesson.id}
              className={`p-6 rounded-2xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                lesson.isLiveNow
                  ? "border-rose-500 bg-rose-50/20 dark:bg-rose-950/20 shadow-md ring-1 ring-rose-500/20"
                  : "border-[hsl(var(--border))] bg-[hsl(var(--card))] shadow-sm hover:shadow-md"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] font-bold text-[hsl(var(--foreground))]">
                    {lesson.groupName}
                  </span>

                  {lesson.isLiveNow && (
                    <span className="flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-bold bg-rose-600 text-white animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                      Jonli efirda
                    </span>
                  )}
                </div>

                <h3 className="text-base font-bold text-[hsl(var(--foreground))]">
                  {lesson.courseName}
                </h3>

                <div className="flex flex-wrap items-center gap-4 text-xs text-[hsl(var(--muted-foreground))]">
                  <span className="flex items-center gap-1 font-mono font-semibold text-[hsl(var(--foreground))]">
                    <Clock className="w-3.5 h-3.5 text-[hsl(var(--primary))]" />
                    {lesson.time}
                  </span>
                  <span className="flex items-center gap-1">
                    <DoorOpen className="w-3.5 h-3.5" />
                    {lesson.room}
                  </span>
                  {!lesson.note && (
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {lesson.studentsCount} nafar o&apos;quvchi
                    </span>
                  )}
                </div>
                {lesson.note && (
                  <p className={`mt-2 text-xs font-semibold ${lesson.kind === "CANCEL" ? "text-rose-600" : "text-amber-600"}`}>{lesson.note}</p>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href={`/teacher/live/${encodeURIComponent(lesson.groupName)}`}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-primary text-white text-xs font-semibold hover:opacity-90 shadow-sm active:scale-95 transition-all cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  Live darsni boshlash
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
