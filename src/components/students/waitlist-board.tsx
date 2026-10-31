"use client";

import { useCallback, useEffect, useState } from "react";
import { Hourglass, Loader2, MessageSquare, Plus, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, fmtDate, Panel, Pill, btnPrimary, btnGhost, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface Entry {
  id: string;
  name: string;
  phone: string;
  note: string | null;
  status: "WAITING" | "NOTIFIED";
  courseId: string | null;
  groupId: string | null;
  courseName: string | null;
  groupName: string | null;
  createdAt: string;
  notifiedAt: string | null;
}
interface Group {
  id: string;
  name: string;
  courseId: string;
  capacity: number;
  students: number;
  free: number;
}
interface Board {
  courses: { id: string; name: string }[];
  groups: Group[];
  entries: Entry[];
}

/** Kutish ro‘yxati: to‘lgan guruhlarga navbat, joy bo‘shasa SMS va "yozildi" belgisi. */
export function WaitlistBoard() {
  const toast = useStableToast();
  const [board, setBoard] = useState<Board | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", courseId: "", groupId: "", note: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setBoard(await api<Board>("/api/v1/owner/waitlist"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/v1/owner/waitlist", { method: "POST", json: form });
      toast.success("Navbatga qo‘shildi");
      setForm({ name: "", phone: "", courseId: "", groupId: "", note: "" });
      load();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const patch = async (id: string, body: Record<string, unknown>, done: string) => {
    try {
      const r = await api<{ sms?: string }>(`/api/v1/owner/waitlist/${id}`, { method: "PATCH", json: body });
      toast.success(body.action === "notify" && r.sms !== "SENT" ? "Belgilandi (SMS yuborilmadi — provayder sozlanmagan)" : done);
      load();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const freeFor = (e: Entry) =>
    (board?.groups ?? []).filter((g) => g.free > 0 && (e.groupId ? g.id === e.groupId : g.courseId === e.courseId));

  return (
    <div className="space-y-6">
      <PageHeader title="Kutish ro‘yxati" description="Guruh to‘lganda navbatga yozing — joy bo‘shasa tizim xabar beradi" />

      <Panel title="Navbatga qo‘shish" icon={<Plus className="w-4 h-4 text-[hsl(var(--primary))]" />}>
        <form onSubmit={add} className="grid grid-cols-1 md:grid-cols-5 gap-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ism" className={inputCls} required />
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Telefon" className={inputCls} required />
          <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value, groupId: "" })} className={inputCls}>
            <option value="">Kurs</option>
            {board?.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} className={inputCls}>
            <option value="">Istalgan guruh</option>
            {board?.groups
              .filter((g) => !form.courseId || g.courseId === form.courseId)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.students}/{g.capacity})
                </option>
              ))}
          </select>
          <button disabled={busy} className={btnPrimary}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Qo‘shish
          </button>
          <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Izoh (qulay vaqt va h.k.)" className={cn(inputCls, "md:col-span-5")} />
        </form>
      </Panel>

      <Panel title={`Navbatda (${board?.entries.length ?? 0})`} icon={<Hourglass className="w-4 h-4 text-amber-500" />}>
        {!board ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : board.entries.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))] py-6 text-center">Navbat bo‘sh</p>
        ) : (
          <div className="divide-y divide-[hsl(var(--border))]">
            {board.entries.map((e, i) => {
              const free = freeFor(e);
              return (
                <div key={e.id} className="py-3 flex flex-wrap items-center gap-3">
                  <span className="w-7 h-7 rounded-full bg-[hsl(var(--muted))] flex items-center justify-center text-xs font-semibold">{i + 1}</span>
                  <div className="flex-1 min-w-[200px]">
                    <p className="font-medium">
                      {e.name}{" "}
                      <a href={`tel:${e.phone}`} className="font-mono text-xs text-[hsl(var(--primary))] hover:underline">
                        {e.phone}
                      </a>
                    </p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      {e.groupName ?? `${e.courseName ?? "Kurs"} — istalgan guruh`} · {fmtDate(e.createdAt)}
                      {e.note ? ` · ${e.note}` : ""}
                    </p>
                  </div>
                  {free.length > 0 ? <Pill tone="green">Bo‘sh joy: {free.map((g) => `${g.name} (${g.free})`).join(", ")}</Pill> : <Pill>Joy yo‘q</Pill>}
                  {e.status === "NOTIFIED" && <Pill tone="sky">Xabar berilgan {e.notifiedAt ? fmtDate(e.notifiedAt) : ""}</Pill>}
                  <div className="flex gap-1">
                    <button onClick={() => patch(e.id, { action: "notify" }, "SMS yuborildi")} className={cn(btnGhost, "h-8")} title="Joy bo‘shadi — SMS">
                      <MessageSquare className="w-4 h-4" />
                    </button>
                    <button onClick={() => patch(e.id, { status: "ENROLLED" }, "Yozildi deb belgilandi")} className={cn(btnGhost, "h-8")} title="Guruhga yozildi">
                      <Check className="w-4 h-4" />
                    </button>
                    <button onClick={() => patch(e.id, { status: "CANCELLED" }, "Navbatdan chiqarildi")} className={cn(btnGhost, "h-8 text-rose-600")} title="Bekor qilish">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
