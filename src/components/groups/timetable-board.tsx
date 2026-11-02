"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, DoorOpen, Loader2, Plus, Trash2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, Panel, btnPrimary, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";
import { LessonChanges } from "./lesson-changes";

const DAYS = [
  ["MONDAY", "Dushanba"],
  ["TUESDAY", "Seshanba"],
  ["WEDNESDAY", "Chorshanba"],
  ["THURSDAY", "Payshanba"],
  ["FRIDAY", "Juma"],
  ["SATURDAY", "Shanba"],
  ["SUNDAY", "Yakshanba"],
] as const;

interface Lesson {
  groupId: string;
  group: string;
  course: string;
  teacherId: string;
  teacher: string;
  roomId: string | null;
  room: string | null;
  day: string;
  startTime: string;
  endTime: string;
  students: number;
  capacity: number;
}
interface Room {
  id: string;
  name: string;
  capacity: number;
  groups: number;
}

const PALETTE = ["bg-violet-500/15 border-violet-500/40", "bg-sky-500/15 border-sky-500/40", "bg-emerald-500/15 border-emerald-500/40", "bg-amber-500/15 border-amber-500/40", "bg-rose-500/15 border-rose-500/40", "bg-teal-500/15 border-teal-500/40"];

/** Haftalik dars jadvali (xona yoki ustoz bo‘yicha filtr) va xonalarni boshqarish. */
export function TimetableBoard() {
  const toast = useStableToast();
  const [data, setData] = useState<{ lessons: Lesson[]; withoutSchedule: { id: string; name: string }[] } | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [filter, setFilter] = useState("");
  const [room, setRoom] = useState({ name: "", capacity: "15" });

  const load = useCallback(async () => {
    try {
      const [t, r] = await Promise.all([api<{ lessons: Lesson[]; withoutSchedule: { id: string; name: string }[] }>("/api/v1/owner/timetable"), api<Room[]>("/api/v1/owner/rooms")]);
      setData(t);
      setRooms(r);
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const teachers = useMemo(() => [...new Map((data?.lessons ?? []).map((l) => [l.teacherId, l.teacher])).entries()], [data]);
  const colorOf = useMemo(() => {
    const ids = [...new Set((data?.lessons ?? []).map((l) => l.roomId ?? "none"))];
    return (id: string | null) => PALETTE[ids.indexOf(id ?? "none") % PALETTE.length];
  }, [data]);
  const lessons = (data?.lessons ?? []).filter((l) => !filter || l.roomId === filter || l.teacherId === filter);

  const addRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api("/api/v1/owner/rooms", { method: "POST", json: { name: room.name, capacity: Number(room.capacity) } });
      setRoom({ name: "", capacity: "15" });
      toast.success("Xona qo‘shildi");
      load();
    } catch (err) {
      toast.error(errText(err));
    }
  };
  const removeRoom = async (r: Room) => {
    if (!confirm(`«${r.name}» xonasi o‘chirilsinmi?`)) return;
    try {
      await api(`/api/v1/owner/rooms/${r.id}`, { method: "DELETE" });
      load();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Dars jadvali" description="Haftalik jadval: qaysi xonada, qaysi ustoz, qaysi guruh. Ustoz va xona bir vaqtda ikki guruhga qo‘yilmaydi." />

      {data && data.withoutSchedule.length > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm flex gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            Jadvali belgilanmagan faol guruhlar: <b>{data.withoutSchedule.map((g) => g.name).join(", ")}</b>. Ular o‘quvchilar ilovasidagi jadvalda va dars
            eslatmalarida ko‘rinmaydi —{" "}
            <a href="/owner/groups" className="underline">
              Guruhlar
            </a>{" "}
            sahifasida «Tahrirlash va jadval».
          </span>
        </div>
      )}

      <Panel
        title="Haftalik jadval"
        icon={<CalendarDays className="w-4 h-4 text-[hsl(var(--primary))]" />}
        action={
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className={cn(inputCls, "w-56 h-9")}>
            <option value="">Hammasi</option>
            <optgroup label="Xonalar">
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Ustozlar">
              {teachers.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </optgroup>
          </select>
        }
      >
        {!data ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-4 xl:grid-cols-7 gap-2">
            {DAYS.map(([day, label]) => {
              const items = lessons.filter((l) => l.day === day);
              return (
                <div key={day} className="rounded-xl bg-[hsl(var(--muted))]/50 p-2 min-h-[120px]">
                  <p className="text-xs font-semibold mb-2 px-1">{label}</p>
                  <div className="space-y-1.5">
                    {items.map((l) => (
                      <div key={`${l.groupId}-${day}`} className={cn("rounded-lg border p-2 text-xs", colorOf(l.roomId))}>
                        <p className="font-mono font-semibold">
                          {l.startTime}–{l.endTime}
                        </p>
                        <p className="font-medium truncate" title={l.group}>
                          {l.group}
                        </p>
                        <p className="text-[hsl(var(--muted-foreground))] truncate">{l.teacher}</p>
                        <p className="text-[hsl(var(--muted-foreground))] truncate">
                          {l.room ?? "onlayn"} · {l.students}/{l.capacity}
                        </p>
                      </div>
                    ))}
                    {items.length === 0 && <p className="text-[11px] text-[hsl(var(--muted-foreground))] px-1">Dars yo‘q</p>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <LessonChanges groups={[...new Map((data?.lessons ?? []).map((l) => [l.groupId, { id: l.groupId, name: l.group }])).values()]} onChanged={load} />

      <Panel title="Xonalar" icon={<DoorOpen className="w-4 h-4 text-emerald-500" />}>
        <form onSubmit={addRoom} className="flex flex-wrap gap-2 mb-4">
          <input value={room.name} onChange={(e) => setRoom({ ...room, name: e.target.value })} placeholder="Xona nomi (masalan, 201)" className={cn(inputCls, "w-56")} required />
          <input value={room.capacity} onChange={(e) => setRoom({ ...room, capacity: e.target.value.replace(/\D/g, "") })} placeholder="O‘rinlar" className={cn(inputCls, "w-28")} />
          <button className={btnPrimary}>
            <Plus className="w-4 h-4" /> Qo‘shish
          </button>
        </form>
        {rooms.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali xona yo‘q. Xona qo‘shilsa, guruh ochishda tanlanadi va to‘qnashuvlar tekshiriladi.</p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-2">
            {rooms.map((r) => (
              <div key={r.id} className="rounded-xl border border-[hsl(var(--border))] p-3 flex items-start justify-between">
                <div>
                  <p className="font-semibold">{r.name}</p>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {r.capacity} o‘rin · {r.groups} guruh
                  </p>
                </div>
                <button onClick={() => removeRoom(r)} className="p-1 text-rose-500 rounded hover:bg-rose-500/10" aria-label="O‘chirish">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
