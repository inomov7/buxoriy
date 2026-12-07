"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Layers, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { api, btnGhost, btnPrimary, errText, inputCls, useStableToast } from "@/components/growth/common";
import { STAGE_BASES, STAGE_COLORS, STAGE_STYLE, type LeadStageDto, type StageBase, type StageColor } from "@/lib/lead-stages";

const API = "/api/v1/owner/lead-stages";

/**
 * Super admin: lid bosqichlarini boshqarish — o‘z bosqichlarini qo‘shadi, nomi/rangini o‘zgartiradi, tartiblaydi, o‘chiradi.
 * Har bosqich asosiy bosqichlardan birining ortidan turadi (hisobot va avtomatika uchun holati shunga teng).
 */
export function LeadStagesButton({ onChanged }: { onChanged: () => void }) {
  const toast = useStableToast();
  const [open, setOpen] = useState(false);
  const [stages, setStages] = useState<LeadStageDto[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [after, setAfter] = useState<StageBase>("FIRST_CALL");
  const [color, setColor] = useState<StageColor>("violet");
  const [edit, setEdit] = useState<{ id: string; name: string; color: StageColor; afterStatus: StageBase } | null>(null);

  const load = async () => {
    try {
      const d = await api<{ stages: LeadStageDto[] }>(API, { cache: "no-store" });
      setStages(d.stages);
    } catch (e) {
      toast.error(errText(e));
    }
  };
  useEffect(() => {
    if (open) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      await load();
      onChanged();
      return true;
    } catch (e) {
      toast.error(errText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run(() => api(API, { method: "POST", json: { name, afterStatus: after, color } }), "Bosqich qo‘shildi")) setName("");
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnGhost} title="Lid bosqichlarini sozlash">
        <Layers className="w-4 h-4" /> Bosqichlar
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/30" onClick={() => setOpen(false)}>
          <aside
            className="absolute right-0 top-0 h-full w-full max-w-md bg-[hsl(var(--card))] border-l border-[hsl(var(--border))] p-5 overflow-y-auto space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <Layers className="w-5 h-5 text-violet-500" /> Lid bosqichlari
              </h3>
              <button type="button" onClick={() => setOpen(false)} className="p-1 cursor-pointer" aria-label="Yopish">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              O‘z bosqichlaringizni qo‘shing — ular kanban’da tanlangan bosqichdan keyin ustun bo‘lib chiqadi. Operatorlar ham ko‘radi.
            </p>

            <form onSubmit={add} className="space-y-2.5 rounded-2xl border border-[hsl(var(--border))] p-3">
              <p className="text-xs font-bold uppercase text-[hsl(var(--muted-foreground))]">Yangi bosqich</p>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nomi (masalan, Uchrashuv belgilandi)" maxLength={40} className={inputCls} />
              <label className="block text-xs text-[hsl(var(--muted-foreground))]">
                Qaysi bosqichdan keyin
                <select value={after} onChange={(e) => setAfter(e.target.value as StageBase)} className={`${inputCls} mt-1`}>
                  {STAGE_BASES.map((b) => (
                    <option key={b.status} value={b.status}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              <ColorPicker value={color} onChange={setColor} />
              <button disabled={busy || name.trim().length < 2} className={`${btnPrimary} w-full justify-center`}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Qo‘shish
              </button>
            </form>

            {!stages ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <div className="space-y-3">
                {STAGE_BASES.map((b) => {
                  const list = stages.filter((s) => s.afterStatus === b.status).sort((x, y) => x.order - y.order);
                  return (
                    <div key={b.status}>
                      <p className="text-sm font-semibold">{b.label}</p>
                      {list.length === 0 ? null : (
                        <ul className="mt-1.5 ml-3 pl-3 border-l-2 border-[hsl(var(--border))] space-y-1.5">
                          {list.map((s, i) =>
                            edit?.id === s.id ? (
                              <li key={s.id} className="space-y-2 rounded-xl border border-[hsl(var(--border))] p-2.5">
                                <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={40} className={inputCls} />
                                <select value={edit.afterStatus} onChange={(e) => setEdit({ ...edit, afterStatus: e.target.value as StageBase })} className={inputCls}>
                                  {STAGE_BASES.map((x) => (
                                    <option key={x.status} value={x.status}>
                                      {x.label} dan keyin
                                    </option>
                                  ))}
                                </select>
                                <ColorPicker value={edit.color} onChange={(c) => setEdit({ ...edit, color: c })} />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    className={btnPrimary}
                                    onClick={async () => {
                                      if (await run(() => api(`${API}/${s.id}`, { method: "PATCH", json: { name: edit.name, color: edit.color, afterStatus: edit.afterStatus } }), "Saqlandi")) setEdit(null);
                                    }}
                                  >
                                    Saqlash
                                  </button>
                                  <button type="button" className={btnGhost} onClick={() => setEdit(null)}>
                                    Bekor
                                  </button>
                                </div>
                              </li>
                            ) : (
                              <li key={s.id} className="flex items-center gap-2 text-sm">
                                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${STAGE_STYLE[s.color]?.dot ?? "bg-slate-500"}`} />
                                <span className="flex-1 min-w-0 truncate">
                                  {s.name} <span className="text-xs text-[hsl(var(--muted-foreground))]">· {s.leadCount ?? 0} lid</span>
                                </span>
                                <IconBtn label="Yuqoriga" disabled={busy || i === 0} onClick={() => void run(() => api(`${API}/${s.id}`, { method: "PATCH", json: { move: "up" } }))}>
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </IconBtn>
                                <IconBtn label="Pastga" disabled={busy || i === list.length - 1} onClick={() => void run(() => api(`${API}/${s.id}`, { method: "PATCH", json: { move: "down" } }))}>
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </IconBtn>
                                <IconBtn label="Tahrirlash" disabled={busy} onClick={() => setEdit({ id: s.id, name: s.name, color: s.color, afterStatus: s.afterStatus })}>
                                  <Pencil className="w-3.5 h-3.5" />
                                </IconBtn>
                                <IconBtn
                                  label="O‘chirish"
                                  disabled={busy}
                                  onClick={() => {
                                    const msg = s.leadCount
                                      ? `«${s.name}» o‘chirilsinmi? Undagi ${s.leadCount} ta lid «${b.label}» ustuniga qaytadi (lidlar o‘chmaydi).`
                                      : `«${s.name}» o‘chirilsinmi?`;
                                    if (window.confirm(msg)) void run(() => api(`${API}/${s.id}`, { method: "DELETE" }), "O‘chirildi");
                                  }}
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                </IconBtn>
                              </li>
                            )
                          )}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

function ColorPicker({ value, onChange }: { value: StageColor; onChange: (c: StageColor) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Rang">
      {STAGE_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={`w-7 h-7 rounded-full cursor-pointer ${STAGE_STYLE[c].dot} ${value === c ? "ring-2 ring-offset-2 ring-[hsl(var(--foreground))] ring-offset-[hsl(var(--card))]" : ""}`}
        />
      ))}
    </div>
  );
}

function IconBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] disabled:opacity-30 cursor-pointer">
      {children}
    </button>
  );
}
