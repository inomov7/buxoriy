"use client";

import { useEffect, useState } from "react";
import { X, Loader2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, btnPrimary, btnGhost, inputCls, useStableToast } from "@/components/growth/common";

const DAYS = [
  ["MONDAY", "Du"],
  ["TUESDAY", "Se"],
  ["WEDNESDAY", "Ch"],
  ["THURSDAY", "Pa"],
  ["FRIDAY", "Ju"],
  ["SATURDAY", "Sh"],
  ["SUNDAY", "Ya"],
] as const;

export interface GroupForEdit {
  id: string;
  name: string;
  courseId: string;
  teacherId: string;
  roomId: string | null;
  maxStudents: number;
  branchId: string | null;
  status: string;
  schedule: { days: string[]; startTime: string; endTime: string } | null;
}

interface Options {
  courses: { id: string; name: string }[];
  teachers: { id: string; name: string }[];
  rooms: { id: string; name: string; capacity: number }[];
  branches: { id: string; name: string }[];
}

/** Guruh ochish va tahrirlash: kurs, ustoz, xona, sig‘im, filial va haftalik jadval (to‘qnashuv serverda tekshiriladi). */
export function GroupFormModal({ group, onClose, onSaved }: { group: GroupForEdit | null; onClose: () => void; onSaved: () => void }) {
  const toast = useStableToast();
  const [opts, setOpts] = useState<Options | null>(null);
  const [form, setForm] = useState({
    name: group?.name ?? "",
    courseId: group?.courseId ?? "",
    teacherId: group?.teacherId ?? "",
    roomId: group?.roomId ?? "",
    maxStudents: String(group?.maxStudents ?? 15),
    branchId: group?.branchId ?? "",
    status: group?.status ?? "ACTIVE",
    days: new Set<string>(group?.schedule?.days ?? ["MONDAY", "WEDNESDAY", "FRIDAY"]),
    startTime: group?.schedule?.startTime ?? "09:00",
    endTime: group?.schedule?.endTime ?? "10:30",
  });
  const [conflict, setConflict] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      api<{ id: string; name: string; isActive: boolean }[]>("/api/v1/owner/courses"),
      api<{ id: string; fullName: string }[]>("/api/v1/owner/teachers"),
      api<{ id: string; name: string; capacity: number }[]>("/api/v1/owner/rooms").catch(() => []),
      api<{ id: string; name: string; isActive?: boolean }[]>("/api/v1/owner/branches").catch(() => []),
    ])
      .then(([courses, teachers, rooms, branches]) => {
        const o: Options = {
          courses: courses.filter((c) => c.isActive !== false).map((c) => ({ id: c.id, name: c.name })),
          teachers: teachers.map((t) => ({ id: t.id, name: t.fullName })),
          rooms,
          branches: Array.isArray(branches) ? branches.filter((b) => b.isActive !== false).map((b) => ({ id: b.id, name: b.name })) : [],
        };
        setOpts(o);
        setForm((f) => ({ ...f, courseId: f.courseId || o.courses[0]?.id || "", teacherId: f.teacherId || o.teachers[0]?.id || "" }));
      })
      .catch((e) => toast.error(errText(e)));
  }, [toast]);

  const toggleDay = (d: string) =>
    setForm((f) => {
      const days = new Set(f.days);
      if (days.has(d)) days.delete(d);
      else days.add(d);
      return { ...f, days };
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setConflict(null);
    const body = {
      name: form.name,
      courseId: form.courseId,
      teacherId: form.teacherId,
      roomId: form.roomId || null,
      maxStudents: Number(form.maxStudents),
      branchId: form.branchId || null,
      days: [...form.days],
      startTime: form.startTime,
      endTime: form.endTime,
      ...(group ? { status: form.status } : {}),
    };
    try {
      const res = await fetch(group ? `/api/v1/owner/groups/${group.id}` : "/api/v1/owner/groups", {
        method: group ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setConflict(data.error);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Saqlab bo‘lmadi");
      toast.success(group ? "Guruh saqlandi" : "Guruh ochildi");
      onSaved();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const selected = opts?.rooms.find((r) => r.id === form.roomId);
  const overCapacity = selected && Number(form.maxStudents) > selected.capacity;

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] shadow-2xl p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-lg">{group ? "Guruhni tahrirlash" : "Yangi guruh ochish"}</h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]" aria-label="Yopish">
            <X className="w-4 h-4" />
          </button>
        </div>
        {!opts ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <>
            <label className="block text-xs font-medium">
              Guruh nomi
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Masalan: ENG-IELTS-02" className={inputCls} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium">
                Kurs
                <select required value={form.courseId} disabled={!!group} onChange={(e) => setForm({ ...form, courseId: e.target.value })} className={inputCls}>
                  {opts.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium">
                Ustoz
                <select required value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })} className={inputCls}>
                  {opts.teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <p className="text-xs font-medium mb-1">Dars kunlari</p>
              <div className="flex gap-1.5">
                {DAYS.map(([d, label]) => (
                  <button
                    type="button"
                    key={d}
                    onClick={() => toggleDay(d)}
                    className={cn(
                      "w-10 h-10 rounded-xl border text-sm font-medium",
                      form.days.has(d) ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] border-transparent" : "border-[hsl(var(--border))]"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium">
                Boshlanishi
                <input type="time" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className={inputCls} />
              </label>
              <label className="block text-xs font-medium">
                Tugashi
                <input type="time" required value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className={inputCls} />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium">
                Xona
                <select value={form.roomId} onChange={(e) => setForm({ ...form, roomId: e.target.value })} className={inputCls}>
                  <option value="">— onlayn / xonasiz —</option>
                  {opts.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.capacity} o‘rin)
                    </option>
                  ))}
                </select>
                {opts.rooms.length === 0 && (
                  <a href="/owner/timetable" className="text-[11px] text-[hsl(var(--primary))] hover:underline">
                    Xonalar qo‘shish → Dars jadvali
                  </a>
                )}
              </label>
              <label className="block text-xs font-medium">
                Sig‘im (o‘quvchi)
                <input type="number" min={1} value={form.maxStudents} onChange={(e) => setForm({ ...form, maxStudents: e.target.value })} className={inputCls} />
                {overCapacity && <span className="text-[11px] text-amber-600">Xona {selected!.capacity} o‘rinli</span>}
              </label>
            </div>

            {(opts.branches.length > 0 || group) && (
              <div className="grid grid-cols-2 gap-3">
                {opts.branches.length > 0 && (
                  <label className="block text-xs font-medium">
                    Filial
                    <select value={form.branchId} onChange={(e) => setForm({ ...form, branchId: e.target.value })} className={inputCls}>
                      <option value="">Asosiy</option>
                      {opts.branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {group && (
                  <label className="block text-xs font-medium">
                    Holat
                    <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}>
                      <option value="ACTIVE">Faol</option>
                      <option value="INACTIVE">To‘xtatilgan</option>
                      <option value="COMPLETED">Tugagan</option>
                    </select>
                  </label>
                )}
              </div>
            )}

            {conflict && (
              <div className="rounded-xl bg-rose-500/10 text-rose-700 dark:text-rose-400 text-sm p-3 flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{conflict}. Boshqa vaqt, xona yoki ustozni tanlang.</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className={btnGhost}>
                Bekor qilish
              </button>
              <button disabled={busy || form.days.size === 0} className={btnPrimary}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} {group ? "Saqlash" : "Guruh ochish"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
