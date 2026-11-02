"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarX2, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, Panel, Pill, btnPrimary, inputCls, useStableToast } from "@/components/growth/common";

interface Change {
  id: string;
  group: string;
  teacher: string;
  date: string;
  kind: "CANCEL" | "MOVE" | "SUBSTITUTE";
  newStart: string | null;
  substitute: string | null;
  reason: string | null;
}

const KIND = { CANCEL: "Bekor", MOVE: "Ko‘chirish", SUBSTITUTE: "O‘rinbosar" } as const;

/** Bitta darsga o‘zgarish: bekor qilish, boshqa vaqtga ko‘chirish yoki o‘rinbosar ustoz. O‘quvchilarga xabar boradi. */
export function LessonChanges({ groups, onChanged }: { groups: { id: string; name: string }[]; onChanged: () => void }) {
  const toast = useStableToast();
  const [rows, setRows] = useState<Change[] | null>(null);
  const [teachers, setTeachers] = useState<{ id: string; fullName: string }[]>([]);
  const [form, setForm] = useState({ groupId: "", date: "", kind: "SUBSTITUTE" as Change["kind"], newStart: "", substituteTeacherId: "", reason: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await api<Change[]>("/api/v1/owner/overrides"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
    api<{ id: string; fullName: string }[]>("/api/v1/owner/teachers").then(setTeachers).catch(() => undefined);
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/v1/owner/overrides", {
        method: "POST",
        json: {
          ...form,
          newStart: form.kind === "MOVE" && form.newStart ? new Date(form.newStart).toISOString() : undefined,
          substituteTeacherId: form.kind === "SUBSTITUTE" ? form.substituteTeacherId : undefined,
        },
      });
      toast.success("Saqlandi — o‘quvchilar va ustozga xabar yuborildi");
      setForm((f) => ({ ...f, date: "", newStart: "", reason: "" }));
      load();
      onChanged();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: Change) => {
    if (!confirm("O‘zgarish bekor qilinsinmi? Dars asl jadval bo‘yicha o‘tadi.")) return;
    try {
      await api(`/api/v1/owner/overrides/${c.id}`, { method: "DELETE" });
      load();
      onChanged();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  return (
    <Panel title="Dars o‘zgarishlari" icon={<CalendarX2 className="w-4 h-4 text-rose-500" />}>
      <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-6 gap-2 mb-4">
        <select required value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} className={cn(inputCls, "md:col-span-2")}>
          <option value="">Guruh</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <input required type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} title="Asl dars sanasi" />
        <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Change["kind"] })} className={inputCls}>
          <option value="SUBSTITUTE">O‘rinbosar ustoz</option>
          <option value="MOVE">Boshqa vaqtga</option>
          <option value="CANCEL">Bekor qilish</option>
        </select>
        {form.kind === "SUBSTITUTE" && (
          <select required value={form.substituteTeacherId} onChange={(e) => setForm({ ...form, substituteTeacherId: e.target.value })} className={inputCls}>
            <option value="">O‘rinbosar</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </select>
        )}
        {form.kind === "MOVE" && <input required type="datetime-local" value={form.newStart} onChange={(e) => setForm({ ...form, newStart: e.target.value })} className={inputCls} title="Yangi vaqt" />}
        {form.kind === "CANCEL" && <span className="hidden md:block" />}
        <button disabled={busy} className={btnPrimary}>
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
        </button>
        <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Sabab (masalan, ustoz kasal) — o‘quvchilarga ko‘rinadi" className={cn(inputCls, "md:col-span-6")} />
      </form>
      {!rows ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Yaqin kunlarda o‘zgarish yo‘q</p>
      ) : (
        <div className="divide-y divide-[hsl(var(--border))]">
          {rows.map((c) => (
            <div key={c.id} className="py-2.5 flex flex-wrap items-center gap-2 text-sm">
              <Pill tone={c.kind === "CANCEL" ? "red" : c.kind === "MOVE" ? "amber" : "sky"}>{KIND[c.kind]}</Pill>
              <span className="font-medium">{c.group}</span>
              <span className="text-[hsl(var(--muted-foreground))]">
                {c.date}
                {c.kind === "MOVE" && c.newStart ? ` → ${new Date(c.newStart).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}
                {c.kind === "SUBSTITUTE" ? ` · ${c.teacher} → ${c.substitute}` : ""}
                {c.reason ? ` · ${c.reason}` : ""}
              </span>
              <button onClick={() => remove(c)} className="ml-auto p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10" aria-label="Bekor qilish">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
