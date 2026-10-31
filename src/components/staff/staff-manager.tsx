"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  UserPlus,
  ShieldCheck,
  KeyRound,
  LogOut,
  Ban,
  CheckCircle2,
  Pencil,
  Loader2,
  X,
  Copy,
  Trash2,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, fmtDate, Panel, Pill, btnPrimary, btnGhost, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

type BaseRole = "OWNER" | "CALL_CENTER" | "TEACHER";

interface StaffRow {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: BaseRole;
  isActive: boolean;
  lastLoginAt: string | null;
  extension: string | null;
  twoFactor: boolean;
  specialty: string | null;
  customRole: { id: string; name: string } | null;
  sessions: number;
}

interface RoleRow {
  id: string;
  name: string;
  appliesTo: "OWNER" | "CALL_CENTER";
  perms: string[];
  description: string | null;
  users: number;
}

interface StaffData {
  me: { id: string; full: boolean };
  staff: StaffRow[];
  roles: RoleRow[];
}

interface Catalog {
  groups: { title: string; items: { key: string; label: string }[] }[];
  presets: { name: string; appliesTo: "OWNER" | "CALL_CENTER"; description: string; perms: string[] }[];
}

const ROLE_LABEL: Record<BaseRole, string> = { OWNER: "Super admin", CALL_CENTER: "Operator", TEACHER: "Ustoz" };
const APPLIES_LABEL = { OWNER: "Admin (cheklangan)", CALL_CENTER: "Operator" } as const;

/** Xodimlar va rollar: qo‘shish, bloklash, parol tiklash, sessiyalarni yopish, rol va ruxsatlar. */
export function StaffManager() {
  const toast = useStableToast();
  const [data, setData] = useState<StaffData | null>(null);
  const [tab, setTab] = useState<"staff" | "roles">("staff");
  const [filter, setFilter] = useState<"ALL" | BaseRole>("ALL");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [credentials, setCredentials] = useState<{ title: string; login: string; password: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<StaffData>("/api/v1/owner/staff"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (row: StaffRow, body: Record<string, unknown>, done: string) => {
    setBusyId(row.id);
    try {
      const r = await api<{ password?: string; login?: string; closedSessions: number }>(`/api/v1/owner/staff/${row.id}`, { method: "PATCH", json: body });
      if (r.password) setCredentials({ title: `${row.name} — yangi parol`, login: r.login ?? row.phone, password: r.password });
      else toast.success(done + (r.closedSessions ? ` (${r.closedSessions} ta sessiya yopildi)` : ""));
      await load();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusyId(null);
    }
  };

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data?.staff ?? []).filter(
      (s) => (filter === "ALL" || s.role === filter) && (!term || s.name.toLowerCase().includes(term) || s.phone.includes(term.replace(/\D/g, "") || "§"))
    );
  }, [data, filter, q]);

  const counts = useMemo(() => {
    const c = { OWNER: 0, CALL_CENTER: 0, TEACHER: 0 };
    for (const s of data?.staff ?? []) c[s.role]++;
    return c;
  }, [data]);

  return (
    <div className="space-y-6">
      <PageHeader title="Xodimlar va rollar" description="Super adminlar, operatorlar va ustozlar: kirish huquqi, rollar, parollar va sessiyalar">
        <button onClick={() => setAdding(true)} className={btnPrimary}>
          <UserPlus className="w-4 h-4" /> Xodim qo‘shish
        </button>
      </PageHeader>

      <div className="inline-flex rounded-xl bg-[hsl(var(--muted))] p-1">
        {(["staff", "roles"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn("px-4 h-8 rounded-lg text-sm", tab === t ? "bg-[hsl(var(--card))] shadow-sm font-medium" : "text-[hsl(var(--muted-foreground))]")}
          >
            {t === "staff" ? "Xodimlar" : "Rollar va ruxsatlar"}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : tab === "staff" ? (
        <Panel>
          <div className="flex flex-wrap items-center gap-2 mb-4">
            {(["ALL", "OWNER", "CALL_CENTER", "TEACHER"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn("h-8 px-3 rounded-lg text-sm border", filter === f ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] border-transparent" : "border-[hsl(var(--border))]")}
              >
                {f === "ALL" ? `Hammasi (${data.staff.length})` : `${ROLE_LABEL[f]} (${counts[f]})`}
              </button>
            ))}
            <div className="relative ml-auto">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism yoki telefon" className={cn(inputCls, "pl-9 w-56")} />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
                  <th className="py-2 pr-3 font-medium">Xodim</th>
                  <th className="py-2 pr-3 font-medium">Lavozim / rol</th>
                  <th className="py-2 pr-3 font-medium">Holat</th>
                  <th className="py-2 pr-3 font-medium">Oxirgi kirish</th>
                  <th className="py-2 font-medium text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {rows.map((s) => {
                  const self = s.id === data.me.id;
                  const roleOptions = data.roles.filter((r) => r.appliesTo === s.role);
                  const canTouch = data.me.full || s.role !== "OWNER" || self;
                  return (
                    <tr key={s.id} className={cn(!s.isActive && "opacity-60")}>
                      <td className="py-3 pr-3">
                        <p className="font-medium">
                          {s.name} {self && <span className="text-xs text-[hsl(var(--muted-foreground))]">(siz)</span>}
                        </p>
                        <p className="text-xs text-[hsl(var(--muted-foreground))] font-mono">
                          {s.phone}
                          {s.extension ? ` · ichki ${s.extension}` : ""}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-col gap-1 items-start">
                          <Pill tone={s.role === "OWNER" ? "violet" : s.role === "CALL_CENTER" ? "sky" : "green"}>{ROLE_LABEL[s.role]}</Pill>
                          {s.role === "TEACHER" ? (
                            s.specialty && <span className="text-xs text-[hsl(var(--muted-foreground))]">{s.specialty}</span>
                          ) : data.me.full && !self ? (
                            <select
                              value={s.customRole?.id ?? ""}
                              disabled={busyId === s.id}
                              onChange={(e) => act(s, { customRoleId: e.target.value || null }, "Rol saqlandi")}
                              className="h-7 text-xs rounded-lg border border-[hsl(var(--border))] bg-transparent px-1.5"
                            >
                              <option value="">To‘liq huquq</option>
                              {roleOptions.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs text-[hsl(var(--muted-foreground))]">{s.customRole?.name ?? "To‘liq huquq"}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {s.isActive ? <Pill tone="green">Faol</Pill> : <Pill tone="red">Bloklangan</Pill>}
                          {s.sessions > 0 && <Pill tone="sky">{s.sessions} ta qurilma</Pill>}
                          {s.twoFactor && <Pill tone="violet">2FA</Pill>}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-xs text-[hsl(var(--muted-foreground))]">{s.lastLoginAt ? fmtDate(s.lastLoginAt, true) : "Kirmagan"}</td>
                      <td className="py-3">
                        {canTouch && (
                          <div className="flex justify-end gap-1">
                            {busyId === s.id && <Loader2 className="w-4 h-4 animate-spin self-center mr-1" />}
                            <IconBtn title="Tahrirlash" onClick={() => setEditing(s)}>
                              <Pencil className="w-4 h-4" />
                            </IconBtn>
                            <IconBtn
                              title="Parolni tiklash"
                              onClick={() => confirm(`${s.name} uchun yangi parol yaratilsinmi? Barcha qurilmalardan chiqariladi.`) && act(s, { resetPassword: true }, "")}
                            >
                              <KeyRound className="w-4 h-4" />
                            </IconBtn>
                            <IconBtn title="Barcha qurilmalardan chiqarish" onClick={() => act(s, { logoutAll: true }, "Qurilmalardan chiqarildi")}>
                              <LogOut className="w-4 h-4" />
                            </IconBtn>
                            {!self &&
                              (s.isActive ? (
                                <IconBtn
                                  title="Bloklash"
                                  danger
                                  onClick={() => confirm(`${s.name} bloklansinmi? Tizimga kira olmaydi.`) && act(s, { isActive: false }, "Bloklandi")}
                                >
                                  <Ban className="w-4 h-4" />
                                </IconBtn>
                              ) : (
                                <IconBtn title="Faollashtirish" onClick={() => act(s, { isActive: true }, "Faollashtirildi")}>
                                  <CheckCircle2 className="w-4 h-4" />
                                </IconBtn>
                              ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[hsl(var(--muted-foreground))]">
                      Xodim topilmadi
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <RolesTab full={data.me.full} onChanged={load} />
      )}

      {adding && (
        <AddStaffModal
          roles={data?.roles ?? []}
          full={!!data?.me.full}
          onClose={() => setAdding(false)}
          onCreated={(c) => {
            setAdding(false);
            setCredentials(c);
            load();
          }}
        />
      )}
      {editing && (
        <EditStaffModal
          row={editing}
          onClose={() => setEditing(null)}
          onSave={async (body) => {
            await act(editing, body, "Saqlandi");
            setEditing(null);
          }}
        />
      )}
      {credentials && <CredentialsModal {...credentials} onClose={() => setCredentials(null)} />}
    </div>
  );
}

function IconBtn({ title, onClick, danger, children }: { title: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn("p-2 rounded-lg hover:bg-[hsl(var(--muted))]", danger && "text-rose-500 hover:bg-rose-500/10")}
    >
      {children}
    </button>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-lg">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))]" aria-label="Yopish">
            <X className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AddStaffModal({
  roles,
  full,
  onClose,
  onCreated,
}: {
  roles: RoleRow[];
  full: boolean;
  onClose: () => void;
  onCreated: (c: { title: string; login: string; password: string }) => void;
}) {
  const toast = useStableToast();
  const [role, setRole] = useState<BaseRole>("CALL_CENTER");
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", password: "", specialty: "", customRoleId: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const options = roles.filter((r) => r.appliesTo === role);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ login: string; password: string }>("/api/v1/owner/staff", {
        method: "POST",
        json: { role, ...form, customRoleId: form.customRoleId || null },
      });
      onCreated({ title: `${form.firstName} ${form.lastName}`.trim() + " — kirish ma'lumotlari", login: r.login, password: r.password });
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Yangi xodim" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {(["CALL_CENTER", "TEACHER", "OWNER"] as const).map((r) => (
            <button
              type="button"
              key={r}
              disabled={r === "OWNER" && !full}
              onClick={() => {
                setRole(r);
                set("customRoleId", "");
              }}
              className={cn(
                "h-10 rounded-xl border text-sm disabled:opacity-40",
                role === r ? "border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/10 font-medium" : "border-[hsl(var(--border))]"
              )}
            >
              {ROLE_LABEL[r]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input value={form.firstName} onChange={(e) => set("firstName", e.target.value)} placeholder="Ism" className={inputCls} required />
          <input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} placeholder="Familiya" className={inputCls} />
        </div>
        <input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="Telefon: 90 123 45 67" className={inputCls} required />
        {role === "TEACHER" && <input value={form.specialty} onChange={(e) => set("specialty", e.target.value)} placeholder="Mutaxassislik (masalan, Ingliz tili)" className={inputCls} />}
        {role !== "TEACHER" && full && (
          <div>
            <label className="text-xs font-medium">Rol</label>
            <select value={form.customRoleId} onChange={(e) => set("customRoleId", e.target.value)} className={inputCls}>
              <option value="">To‘liq huquq{role === "OWNER" ? " (asosiy super admin kabi)" : " (oddiy operator)"}</option>
              {options.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            {role === "OWNER" && !form.customRoleId && (
              <p className="text-xs text-amber-600 mt-1">Rolsiz super admin hamma narsani, jumladan xodimlar va rollarni boshqaradi.</p>
            )}
          </div>
        )}
        <input
          value={form.password}
          onChange={(e) => set("password", e.target.value)}
          placeholder="Parol (bo‘sh qoldirsangiz — avtomatik)"
          className={inputCls}
          autoComplete="new-password"
        />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={btnGhost}>
            Bekor qilish
          </button>
          <button disabled={busy} className={btnPrimary}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} Qo‘shish
          </button>
        </div>
      </form>
    </Modal>
  );
}

function EditStaffModal({ row, onClose, onSave }: { row: StaffRow; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<void> }) {
  const [form, setForm] = useState({ firstName: row.firstName, lastName: row.lastName, phone: row.phone });
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`${row.name} — tahrirlash`} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          await onSave(form);
          setBusy(false);
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="Ism" className={inputCls} required />
          <input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} placeholder="Familiya" className={inputCls} />
        </div>
        <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Telefon" className={inputCls} required />
        <p className="text-xs text-[hsl(var(--muted-foreground))]">Telefon (login) o‘zgarsa, xodim barcha qurilmalardan chiqariladi.</p>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={btnGhost}>
            Bekor qilish
          </button>
          <button disabled={busy} className={btnPrimary}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
          </button>
        </div>
      </form>
    </Modal>
  );
}

function CredentialsModal({ title, login, password, onClose }: { title: string; login: string; password: string; onClose: () => void }) {
  const toast = useStableToast();
  const text = `Login: ${login}\nParol: ${password}`;
  return (
    <Modal title={title} onClose={onClose}>
      <div className="rounded-xl bg-[hsl(var(--muted))] p-4 font-mono text-sm space-y-1">
        <p>Login: {login}</p>
        <p>Parol: {password}</p>
      </div>
      <p className="text-xs text-[hsl(var(--muted-foreground))] mt-3">Parol faqat hozir ko‘rinadi — xodimga xavfsiz yo‘l bilan yetkazing. Xodim kirgach, parolini o‘zgartirsin.</p>
      <div className="flex justify-end gap-2 mt-4">
        <button
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => toast.success("Nusxa olindi"),
              () => toast.error("Nusxa olib bo‘lmadi")
            )
          }
          className={btnGhost}
        >
          <Copy className="w-4 h-4" /> Nusxa olish
        </button>
        <button onClick={onClose} className={btnPrimary}>
          Tayyor
        </button>
      </div>
    </Modal>
  );
}

function RolesTab({ full, onChanged }: { full: boolean; onChanged: () => void }) {
  const toast = useStableToast();
  const [catalog, setCatalog] = useState<(Catalog & { roles: RoleRow[] }) | null>(null);
  const [editing, setEditing] = useState<Partial<RoleRow> | null>(null);

  const load = useCallback(async () => {
    try {
      setCatalog(await api<Catalog & { roles: RoleRow[] }>("/api/v1/owner/roles"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    if (full) load();
  }, [full, load]);

  if (!full) {
    return (
      <Panel>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Rollar va ruxsatlarni faqat asosiy (to‘liq huquqli) super admin boshqaradi.</p>
      </Panel>
    );
  }
  if (!catalog) return <Loader2 className="w-6 h-6 animate-spin" />;

  const labelOf = new Map(catalog.groups.flatMap((g) => g.items.map((i) => [i.key, i.label] as const)));
  const remove = async (r: RoleRow) => {
    if (!confirm(`"${r.name}" roli o‘chirilsinmi?`)) return;
    try {
      await api(`/api/v1/owner/roles/${r.id}`, { method: "DELETE" });
      toast.success("Rol o‘chirildi");
      load();
      onChanged();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  return (
    <div className="space-y-6">
      <Panel
        title="Rollar"
        icon={<ShieldCheck className="w-4 h-4 text-violet-500" />}
        action={
          <button onClick={() => setEditing({ appliesTo: "OWNER", perms: [] })} className={btnPrimary}>
            <Plus className="w-4 h-4" /> Yangi rol
          </button>
        }
      >
        <p className="text-sm text-[hsl(var(--muted-foreground))] mb-4">
          Rol biriktirilgan xodim faqat belgilangan bo‘limlarni ko‘radi va faqat ruxsat berilgan amallarni bajaradi. Rolsiz super admin — to‘liq huquqli.
        </p>
        {catalog.roles.length === 0 ? (
          <p className="text-sm">Hali rol yo‘q — quyidagi tayyor shablonlardan boshlang.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {catalog.roles.map((r) => (
              <div key={r.id} className="rounded-xl border border-[hsl(var(--border))] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{r.name}</p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))]">
                      {APPLIES_LABEL[r.appliesTo]} · {r.perms.length} ta ruxsat · <Users className="w-3 h-3 inline" /> {r.users}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <IconBtn title="Tahrirlash" onClick={() => setEditing(r)}>
                      <Pencil className="w-4 h-4" />
                    </IconBtn>
                    <IconBtn title="O‘chirish" danger onClick={() => remove(r)}>
                      <Trash2 className="w-4 h-4" />
                    </IconBtn>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 mt-3">
                  {r.perms.map((p) => (
                    <span key={p} className="text-[11px] px-2 py-0.5 rounded-full bg-[hsl(var(--muted))]">
                      {labelOf.get(p) ?? p}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Tayyor shablonlar">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {catalog.presets.map((p) => {
            const exists = catalog.roles.some((r) => r.name === p.name);
            return (
              <div key={p.name} className="rounded-xl border border-[hsl(var(--border))] p-4 flex flex-col">
                <p className="font-semibold">{p.name}</p>
                <p className="text-xs text-[hsl(var(--muted-foreground))] flex-1">
                  {APPLIES_LABEL[p.appliesTo]} · {p.description}
                </p>
                <button disabled={exists} onClick={() => setEditing({ name: p.name, appliesTo: p.appliesTo, perms: p.perms, description: p.description })} className={cn(btnGhost, "mt-3")}>
                  {exists ? "Qo‘shilgan" : "Shablondan yaratish"}
                </button>
              </div>
            );
          })}
        </div>
      </Panel>

      {editing && (
        <RoleEditor
          role={editing}
          groups={catalog.groups}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function RoleEditor({
  role,
  groups,
  onClose,
  onSaved,
}: {
  role: Partial<RoleRow>;
  groups: Catalog["groups"];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useStableToast();
  const [name, setName] = useState(role.name ?? "");
  const [description, setDescription] = useState(role.description ?? "");
  const [appliesTo, setAppliesTo] = useState<"OWNER" | "CALL_CENTER">(role.appliesTo ?? "OWNER");
  const [perms, setPerms] = useState<Set<string>>(new Set(role.perms ?? []));
  const [busy, setBusy] = useState(false);

  const toggle = (k: string) =>
    setPerms((p) => {
      const n = new Set(p);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const save = async () => {
    setBusy(true);
    try {
      const body = { name, description, appliesTo, perms: [...perms] };
      if (role.id) await api(`/api/v1/owner/roles/${role.id}`, { method: "PATCH", json: body });
      else await api("/api/v1/owner/roles", { method: "POST", json: body });
      toast.success("Rol saqlandi");
      onSaved();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={role.id ? `Rol: ${role.name}` : "Yangi rol"} onClose={onClose}>
      <div className="space-y-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Rol nomi (masalan, Buxgalter)" className={inputCls} />
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Qisqa tavsif (ixtiyoriy)" className={inputCls} />
        {!role.id && (
          <div className="grid grid-cols-2 gap-2">
            {(["OWNER", "CALL_CENTER"] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setAppliesTo(a)}
                className={cn("h-9 rounded-xl border text-sm", appliesTo === a ? "border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/10 font-medium" : "border-[hsl(var(--border))]")}
              >
                {APPLIES_LABEL[a]}
              </button>
            ))}
          </div>
        )}
        <div className="space-y-3 pt-1">
          {groups.map((g) => (
            <div key={g.title}>
              <p className="text-xs font-semibold text-[hsl(var(--muted-foreground))] uppercase tracking-wide mb-1.5">{g.title}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {g.items.map((i) => (
                  <label key={i.key} className="flex items-start gap-2 text-sm cursor-pointer">
                    <input type="checkbox" checked={perms.has(i.key)} onChange={() => toggle(i.key)} className="mt-0.5" />
                    {i.label}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={btnGhost}>
            Bekor qilish
          </button>
          <button onClick={save} disabled={busy || !name.trim() || perms.size === 0} className={btnPrimary}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlash
          </button>
        </div>
      </div>
    </Modal>
  );
}
