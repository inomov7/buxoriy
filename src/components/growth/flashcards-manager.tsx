"use client";

import { useCallback, useEffect, useState } from "react";
import { Layers, Plus, Loader2, Pencil, Trash2, X, Users } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { cn } from "@/lib/utils";
import { useStableToast, api, errText, ago, Panel, Pill, inputCls, btnPrimary, btnGhost } from "./common";

interface Deck {
  id: string;
  title: string;
  description: string | null;
  courseId: string;
  courseName: string;
  groupId: string | null;
  groupName: string | null;
  cards: number;
  updatedAt: string;
}

interface ListData {
  courses: { id: string; name: string }[];
  groups: { id: string; name: string; courseId: string }[];
  decks: Deck[];
}

interface DeckDetail {
  id: string;
  title: string;
  description: string | null;
  text: string;
  cards: { id: string; front: string; back: string; example: string | null }[];
  stats: Record<string, { students: number; correct: number; wrong: number }>;
}

const EMPTY_FORM = { title: "", description: "", courseId: "", groupId: "", text: "" };

/** So'z kartochkalari to'plamlari — o'quvchilar ilovada kunlik takrorlaydi (Leitner usuli). */
export function FlashcardsManager() {
  const toast = useStableToast();
  const [data, setData] = useState<ListData | null>(null);
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [detail, setDetail] = useState<DeckDetail | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Deck | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<ListData>("/api/v1/staff/flashcards"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setDetail(null);
    setForm({ ...EMPTY_FORM, courseId: data?.courses[0]?.id ?? "" });
    setEditing({ id: null });
  };

  const openEdit = async (deck: Deck) => {
    try {
      const d = await api<DeckDetail>(`/api/v1/staff/flashcards/${deck.id}`);
      setDetail(d);
      setForm({
        title: d.title,
        description: d.description ?? "",
        courseId: deck.courseId,
        groupId: deck.groupId ?? "",
        text: d.text,
      });
      setEditing({ id: deck.id });
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      if (editing.id) {
        await api(`/api/v1/staff/flashcards/${editing.id}`, {
          method: "PUT",
          json: { title: form.title, description: form.description, text: form.text },
        });
        toast.success("To'plam yangilandi");
      } else {
        const res = await api<{ cards: number }>("/api/v1/staff/flashcards", { method: "POST", json: form });
        toast.success(`${res.cards} ta kartochka qo'shildi`);
      }
      setEditing(null);
      load();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await api(`/api/v1/staff/flashcards/${deleting.id}`, { method: "DELETE" });
      toast.success("To'plam o'chirildi");
      setDeleting(null);
      load();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  const cardCount = form.text.split("\n").filter((l) => l.trim()).length;
  const groupsForCourse = data?.groups.filter((g) => g.courseId === form.courseId) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader title="So'z kartochkalari" description="O'quvchilar ilovada har kuni takrorlaydi: unutayotgan so'zlar tez-tez chiqadi">
        <button onClick={openNew} className={btnPrimary} disabled={!data?.courses.length}>
          <Plus className="w-4 h-4" />
          Yangi to&apos;plam
        </button>
      </PageHeader>

      {!data ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--muted-foreground))]" />
        </div>
      ) : data.decks.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<Layers className="w-8 h-8 text-[hsl(var(--muted-foreground))]" />}
            title="Hali to'plam yo'q"
            description="Dars so'zlarini kiriting — o'quvchilar ilovadagi «Kunlik mashq»da yodlaydi."
            action={
              <button onClick={openNew} className={btnPrimary} disabled={!data.courses.length}>
                <Plus className="w-4 h-4" />
                Birinchi to&apos;plam
              </button>
            }
          />
        </Panel>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.decks.map((d) => (
            <div key={d.id} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-950/50 flex items-center justify-center">
                  <Layers className="w-5 h-5 text-sky-600 dark:text-sky-300" />
                </div>
                <div className="flex gap-1">
                  <button onClick={() => openEdit(d)} className="p-2 rounded-lg hover:bg-[hsl(var(--muted))] cursor-pointer" aria-label="Tahrirlash">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setDeleting(d)}
                    className="p-2 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 text-red-600 cursor-pointer"
                    aria-label="O'chirish"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <h3 className="font-bold text-[hsl(var(--foreground))] mt-3">{d.title}</h3>
              {d.description && <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1 line-clamp-2">{d.description}</p>}
              <div className="flex flex-wrap gap-1.5 mt-3">
                <Pill tone="sky">{d.cards} ta so&apos;z</Pill>
                <Pill tone="violet">{d.courseName}</Pill>
                <Pill>{d.groupName ?? "Kursdagi barcha guruhlar"}</Pill>
              </div>
              <div className="text-xs text-[hsl(var(--muted-foreground))] mt-auto pt-3">Yangilandi: {ago(d.updatedAt)}</div>
            </div>
          ))}
        </div>
      )}

      {editing && data && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <form
            onSubmit={save}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[hsl(var(--foreground))]">{editing.id ? "To'plamni tahrirlash" : "Yangi to'plam"}</h2>
              <button type="button" onClick={() => setEditing(null)} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] cursor-pointer" aria-label="Yopish">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Nomi: Unit 3 — Food"
                className={inputCls}
                required
              />
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Izoh (ixtiyoriy)"
                className={inputCls}
              />
              <select
                value={form.courseId}
                onChange={(e) => setForm({ ...form, courseId: e.target.value, groupId: "" })}
                className={inputCls}
                disabled={Boolean(editing.id)}
                aria-label="Kurs"
              >
                {data.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={form.groupId}
                onChange={(e) => setForm({ ...form, groupId: e.target.value })}
                className={inputCls}
                disabled={Boolean(editing.id)}
                aria-label="Guruh"
              >
                <option value="">Kursdagi barcha guruhlar</option>
                {groupsForCourse.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex justify-between text-xs text-[hsl(var(--muted-foreground))] mb-1.5">
                <span>
                  Har qatorda bitta so&apos;z: <b>so&apos;z - tarjima - misol</b> (misol ixtiyoriy). Excel&apos;dan nusxa olsangiz ham bo&apos;ladi.
                </span>
                <span>{cardCount} ta</span>
              </div>
              <textarea
                value={form.text}
                onChange={(e) => setForm({ ...form, text: e.target.value })}
                rows={12}
                placeholder={"apple - olma - I eat an apple every day\nbook - kitob\nhouse - uy - This is my house"}
                className={cn(inputCls, "h-auto py-2.5 font-mono leading-relaxed")}
                required
              />
            </div>
            {detail && detail.cards.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-[hsl(var(--foreground))] mb-2 flex items-center gap-1.5">
                  <Users className="w-4 h-4" />
                  O&apos;quvchilar natijasi
                </h3>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-[hsl(var(--border))]">
                  <table className="w-full text-sm">
                    <thead className="text-xs text-[hsl(var(--muted-foreground))] bg-[hsl(var(--muted))]/50 text-left">
                      <tr>
                        <th className="px-3 py-2 font-semibold">So&apos;z</th>
                        <th className="px-3 py-2 font-semibold">O&apos;quvchilar</th>
                        <th className="px-3 py-2 font-semibold">To&apos;g&apos;ri / xato</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[hsl(var(--border))]">
                      {detail.cards.map((c) => {
                        const s = detail.stats[c.id];
                        const hard = s && s.wrong > s.correct;
                        return (
                          <tr key={c.id}>
                            <td className="px-3 py-1.5">
                              <span className="font-medium">{c.front}</span>
                              <span className="text-[hsl(var(--muted-foreground))]"> — {c.back}</span>
                            </td>
                            <td className="px-3 py-1.5">{s?.students ?? 0}</td>
                            <td className={cn("px-3 py-1.5", hard && "text-red-600 font-semibold")}>
                              {s ? `${s.correct} / ${s.wrong}` : "—"}
                              {hard && " · qiyin"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className={btnGhost}>
                Bekor qilish
              </button>
              <button type="submit" disabled={saving} className={btnPrimary}>
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        title="To'plamni o'chirish"
        description={`«${deleting?.title}» va o'quvchilarning shu so'zlar bo'yicha takrorlash tarixi o'chiriladi.`}
        confirmText="O'chirish"
      />
    </div>
  );
}
