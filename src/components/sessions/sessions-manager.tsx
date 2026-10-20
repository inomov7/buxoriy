"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Monitor,
  Smartphone,
  LogOut,
  Loader2,
  Search,
  ShieldCheck,
  Settings2,
  RefreshCw,
  History,
  Users,
  X,
} from "lucide-react";
import { ConfirmModal } from "@/components/shared/confirm-modal";

type Role = "OWNER" | "TEACHER" | "CALL_CENTER" | "STUDENT";

interface SessionUser {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: Role;
  maxSessions: number | null;
  limit: number;
  limitIsCustom: boolean;
}

interface SessionRow {
  id: string;
  channel: "web" | "mobile";
  device: string | null;
  ip: string | null;
  createdAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
  user: SessionUser;
}

interface Policy {
  maxSessionsOwner: number;
  maxSessionsTeacher: number;
  maxSessionsOperator: number;
  maxSessionsStudent: number;
  sessionLimitMode: "REPLACE_OLDEST" | "BLOCK_NEW" | string;
  sessionIdleDays: number;
}

interface ListResponse {
  currentSessionId: string | null;
  canManageOthers: boolean;
  canEditPolicy: boolean;
  policy: Policy;
  sessions: SessionRow[];
}

const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Direktor",
  TEACHER: "O'qituvchi",
  CALL_CENTER: "Operator",
  STUDENT: "O'quvchi",
};

const ROLE_COLORS: Record<Role, string> = {
  OWNER: "bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300",
  TEACHER: "bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300",
  CALL_CENTER: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  STUDENT: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
};

const REASON_LABELS: Record<string, string> = {
  logout: "O'zi chiqdi",
  admin: "Administrator tugatdi",
  limit: "Chegara oshdi",
  password: "Parol o'zgardi",
  blocked: "Hisob bloklandi",
  self: "Boshqa qurilmadan tugatildi",
  idle: "Uzoq vaqt faolsiz",
};

function ago(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "hozir";
  if (min < 60) return `${min} daqiqa oldin`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} soat oldin`;
  return `${Math.floor(h / 24)} kun oldin`;
}

function fmt(iso: string) {
  return new Date(iso).toLocaleString("uz-UZ", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const limitText = (n: number) => (n === 0 ? "cheklanmagan" : `${n} ta`);

/**
 * Faol sessiyalarni boshqarish:
 *  - direktor: barcha foydalanuvchilar + umumiy siyosat
 *  - operator: o'qituvchi va o'quvchilar
 *  - o'qituvchi (mineOnly): faqat o'z qurilmalari
 */
export function SessionsManager({ mineOnly = false }: { mineOnly?: boolean }) {
  const [data, setData] = useState<ListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"active" | "history">("active");
  const [role, setRole] = useState<Role | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<
    | { kind: "one"; session: SessionRow }
    | { kind: "all"; user: SessionUser; count: number }
    | null
  >(null);
  const [limitUser, setLimitUser] = useState<SessionUser | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (mineOnly) params.set("mine", "1");
    if (tab === "history") params.set("history", "1");
    if (role !== "ALL") params.set("role", role);
    if (query.trim()) params.set("q", query.trim());
    try {
      const res = await fetch(`/api/v1/sessions?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Yuklab bo'lmadi");
      setData(json);
    } catch (e) {
      setMessage({ type: "error", text: e instanceof Error ? e.message : "Xatolik" });
    } finally {
      setLoading(false);
    }
  }, [mineOnly, tab, role, query]);

  useEffect(() => {
    const t = setTimeout(load, query ? 300 : 0);
    // Ro'yxat har 30 soniyada yangilanadi — yangi kirishlar darhol ko'rinadi
    const id = setInterval(load, 30_000);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, [load, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, { user: SessionUser; sessions: SessionRow[] }>();
    for (const s of data?.sessions ?? []) {
      const entry = map.get(s.user.id) ?? { user: s.user, sessions: [] };
      entry.sessions.push(s);
      map.set(s.user.id, entry);
    }
    return [...map.values()];
  }, [data]);

  const revokeOne = async (s: SessionRow) => {
    setBusy(s.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/sessions/${s.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Tugatib bo'lmadi");
      if (json.current) {
        window.location.href = "/api/v1/auth/logout?reason=session_ended";
        return;
      }
      setMessage({ type: "success", text: `${s.user.firstName} — ${s.device ?? "qurilma"} sessiyasi tugatildi` });
      load();
    } catch (e) {
      setMessage({ type: "error", text: e instanceof Error ? e.message : "Xatolik" });
    } finally {
      setBusy(null);
    }
  };

  const revokeAll = async (user: SessionUser) => {
    setBusy(user.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/sessions/users/${user.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Tugatib bo'lmadi");
      setMessage({
        type: "success",
        text: `${user.firstName} ${user.lastName}: ${json.closed} ta sessiya tugatildi`,
      });
      load();
    } catch (e) {
      setMessage({ type: "error", text: e instanceof Error ? e.message : "Xatolik" });
    } finally {
      setBusy(null);
    }
  };

  const roleTabs: Array<Role | "ALL"> = data?.canEditPolicy
    ? ["ALL", "TEACHER", "STUDENT", "CALL_CENTER", "OWNER"]
    : ["ALL", "TEACHER", "STUDENT"];

  const totalActive = tab === "active" ? (data?.sessions.length ?? 0) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            {mineOnly ? "Faol qurilmalarim" : "Sessiyalar"}
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            {mineOnly
              ? "Hisobingizga qaysi qurilmalardan kirilgan — notanish qurilmani darhol chiqarib yuboring"
              : "Kim, qaysi qurilmadan tizimda — sessiyani tugatish va bir login uchun qurilmalar chegarasi"}
          </p>
        </div>
        <button
          onClick={() => {
            setLoading(true);
            load();
          }}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] cursor-pointer w-fit"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Yangilash
        </button>
      </div>

      {data && !mineOnly && <PolicyCard policy={data.policy} editable={data.canEditPolicy} onSaved={load} />}

      {message && (
        <div
          className={`p-3 rounded-xl text-xs font-medium flex items-center justify-between gap-3 ${
            message.type === "success"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
              : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
          }`}
        >
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)} aria-label="Yopish" className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filtrlar */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="flex items-center p-1 rounded-xl bg-[hsl(var(--muted))] w-fit">
          {(
            [
              ["active", "Faol", Users],
              ["history", "Tugatilganlar", History],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                tab === key
                  ? "bg-[hsl(var(--card))] text-[hsl(var(--foreground))] shadow-sm"
                  : "text-[hsl(var(--muted-foreground))]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
              {key === "active" && totalActive !== null && (
                <span className="px-1.5 rounded-md bg-[hsl(var(--primary))] text-white text-[10px]">{totalActive}</span>
              )}
            </button>
          ))}
        </div>

        {!mineOnly && (
          <>
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ism yoki telefon bo'yicha qidiruv..."
                className="w-full h-9 pl-10 pr-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm"
              />
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {roleTabs.map((r) => (
                <button
                  key={r}
                  onClick={() => setRole(r)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                    role === r
                      ? "bg-[hsl(var(--primary))] text-white shadow-sm"
                      : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                  }`}
                >
                  {r === "ALL" ? "Barchasi" : ROLE_LABELS[r]}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Ro'yxat */}
      {loading && !data ? (
        <div className="p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" />
        </div>
      ) : grouped.length === 0 ? (
        <div className="p-12 text-center text-sm text-[hsl(var(--muted-foreground))] rounded-2xl border border-dashed border-[hsl(var(--border))]">
          {tab === "active" ? "Faol sessiyalar topilmadi" : "Tugatilgan sessiyalar yo'q"}
        </div>
      ) : (
        <div className="grid gap-3">
          {grouped.map(({ user, sessions }) => {
            const over = tab === "active" && user.limit > 0 && sessions.length > user.limit;
            const isMe = sessions.some((s) => s.id === data?.currentSessionId);
            return (
              <div
                key={user.id}
                className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-[hsl(var(--border))] bg-[hsl(var(--muted))]/40">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl gradient-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {(user.firstName[0] ?? "") + (user.lastName[0] ?? "")}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-[hsl(var(--foreground))] truncate">
                          {user.firstName} {user.lastName}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${ROLE_COLORS[user.role]}`}>
                          {ROLE_LABELS[user.role]}
                        </span>
                        {isMe && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[hsl(var(--primary))]/10 text-[hsl(var(--primary))]">
                            Siz
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[hsl(var(--muted-foreground))] font-mono">{user.phone}</div>
                    </div>
                  </div>

                  {tab === "active" && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                          over
                            ? "bg-red-500/10 text-red-600"
                            : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
                        }`}
                        title={user.limitIsCustom ? "Shaxsiy chegara" : "Rol bo'yicha umumiy chegara"}
                      >
                        {sessions.length} / {user.limit === 0 ? "∞" : user.limit} qurilma
                        {user.limitIsCustom && " ★"}
                      </span>
                      {data?.canManageOthers && !(isMe && !data.canEditPolicy) && (
                        <button
                          onClick={() => setLimitUser(user)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[hsl(var(--border))] text-xs font-semibold hover:bg-[hsl(var(--muted))] cursor-pointer"
                        >
                          <Settings2 className="w-3.5 h-3.5" />
                          Chegara
                        </button>
                      )}
                      {(sessions.length > 1 || !isMe) && (
                        <button
                          disabled={busy === user.id}
                          onClick={() => setConfirm({ kind: "all", user, count: sessions.length })}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {busy === user.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                          {isMe ? "Boshqalarini tugatish" : "Barchasini tugatish"}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <ul className="divide-y divide-[hsl(var(--border))]">
                  {sessions.map((s) => {
                    const current = s.id === data?.currentSessionId;
                    return (
                      <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              s.channel === "mobile"
                                ? "bg-emerald-500/10 text-emerald-600"
                                : "bg-blue-500/10 text-blue-600"
                            }`}
                          >
                            {s.channel === "mobile" ? <Smartphone className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[hsl(var(--foreground))] flex items-center gap-2">
                              <span className="truncate">{s.device ?? (s.channel === "mobile" ? "Mobil ilova" : "Brauzer")}</span>
                              {current && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-600">
                                  Joriy qurilma
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[hsl(var(--muted-foreground))]">
                              {tab === "active" ? (
                                <>
                                  Kirgan: {fmt(s.createdAt)} · Oxirgi faollik: {ago(s.lastSeenAt)}
                                  {s.ip && ` · IP ${s.ip}`}
                                </>
                              ) : (
                                <>
                                  {fmt(s.createdAt)} — {s.revokedAt ? fmt(s.revokedAt) : "—"} ·{" "}
                                  {REASON_LABELS[s.revokedReason ?? ""] ?? s.revokedReason ?? "Tugatilgan"}
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        {tab === "active" && (
                          <button
                            disabled={busy === s.id}
                            onClick={() => setConfirm({ kind: "one", session: s })}
                            className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-300 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {busy === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                            {current ? "Chiqish" : "Tugatish"}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      <p className="flex items-start gap-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-px" />
        Tugatilgan sessiyadagi foydalanuvchi bir necha soniya ichida tizimdan chiqariladi va qayta login qilishi kerak
        bo&apos;ladi. Barcha amallar faoliyat tarixiga yoziladi.
      </p>

      {confirm && (
        <ConfirmModal
          isOpen
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            const c = confirm;
            setConfirm(null);
            if (c.kind === "one") revokeOne(c.session);
            else revokeAll(c.user);
          }}
          title={confirm.kind === "one" ? "Sessiyani tugatish" : "Barcha sessiyalarni tugatish"}
          description={
            confirm.kind === "one"
              ? `${confirm.session.user.firstName} ${confirm.session.user.lastName} — "${
                  confirm.session.device ?? "qurilma"
                }" dan tizimdan chiqariladi.`
              : `${confirm.user.firstName} ${confirm.user.lastName} ${confirm.count} ta qurilmadan chiqariladi.`
          }
          confirmText="Ha, tugatish"
          cancelText="Bekor qilish"
          variant="danger"
        />
      )}

      {limitUser && data && (
        <LimitModal
          user={limitUser}
          roleDefault={
            {
              OWNER: data.policy.maxSessionsOwner,
              TEACHER: data.policy.maxSessionsTeacher,
              CALL_CENTER: data.policy.maxSessionsOperator,
              STUDENT: data.policy.maxSessionsStudent,
            }[limitUser.role]
          }
          onClose={() => setLimitUser(null)}
          onSaved={(text) => {
            setLimitUser(null);
            setMessage({ type: "success", text });
            load();
          }}
        />
      )}
    </div>
  );
}

/** Umumiy siyosat: har bir rol uchun chegara, chegara to'lganda nima bo'lishi va faolsizlik muddati. */
function PolicyCard({ policy, editable, onSaved }: { policy: Policy; editable: boolean; onSaved: () => void }) {
  const [form, setForm] = useState(policy);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/sessions/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Saqlanmadi");
      setOpen(false);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xatolik");
    } finally {
      setSaving(false);
    }
  };

  const rows = [
    ["maxSessionsTeacher", "O'qituvchi"],
    ["maxSessionsStudent", "O'quvchi"],
    ["maxSessionsOperator", "Operator"],
    ["maxSessionsOwner", "Direktor"],
  ] as const;

  return (
    <div className="p-4 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-xs">
          {rows.map(([key, label]) => (
            <span key={key} className="px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]">
              {label}: <b>{limitText(policy[key])}</b>
            </span>
          ))}
          <span className="px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]">
            Chegara to&apos;lsa:{" "}
            <b>{policy.sessionLimitMode === "BLOCK_NEW" ? "yangi kirish rad etiladi" : "eng eski qurilma chiqariladi"}</b>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]">
            Faolsizlik:{" "}
            <b>{policy.sessionIdleDays === 0 ? "cheklanmagan" : `${policy.sessionIdleDays} kundan keyin chiqariladi`}</b>
          </span>
        </div>
        {editable && (
          <button
            onClick={() => {
              setForm(policy);
              setOpen((v) => !v);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-xs font-semibold cursor-pointer w-fit shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Qoidalarni o&apos;zgartirish
          </button>
        )}
      </div>

      {open && editable && (
        <div className="pt-3 border-t border-[hsl(var(--border))] space-y-3">
          <p className="text-xs text-[hsl(var(--muted-foreground))]">
            Bir login bilan bir vaqtda nechta qurilmadan kirish mumkin (0 — cheklanmagan). Alohida foydalanuvchiga
            ro&apos;yxatdan shaxsiy chegara ham qo&apos;yish mumkin.
          </p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {rows.map(([key, label]) => (
              <label key={key} className="text-xs font-semibold text-[hsl(var(--foreground))] space-y-1">
                <span>{label}</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: Number(e.target.value) }))}
                  className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-normal"
                />
              </label>
            ))}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-[hsl(var(--foreground))] space-y-1">
              <span>Chegara to&apos;lganda</span>
              <select
                value={form.sessionLimitMode}
                onChange={(e) => setForm((f) => ({ ...f, sessionLimitMode: e.target.value }))}
                className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-normal"
              >
                <option value="REPLACE_OLDEST">Eng eski qurilmani chiqarib, yangisini kiritish</option>
                <option value="BLOCK_NEW">Yangi qurilmadan kirishni rad etish</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-[hsl(var(--foreground))] space-y-1">
              <span>Faolsizlikdan keyin avtomatik chiqarish (kun, 0 — o&apos;chiq)</span>
              <input
                type="number"
                min={0}
                max={90}
                value={form.sessionIdleDays}
                onChange={(e) => setForm((f) => ({ ...f, sessionIdleDays: Number(e.target.value) }))}
                className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-normal"
              />
            </label>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setOpen(false)}
              className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold cursor-pointer"
            >
              Bekor qilish
            </button>
            <button
              disabled={saving}
              onClick={save}
              className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Saqlash
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Bitta foydalanuvchi uchun shaxsiy chegara. */
function LimitModal({
  user,
  roleDefault,
  onClose,
  onSaved,
}: {
  user: SessionUser;
  roleDefault: number;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const [value, setValue] = useState<number>(user.maxSessions ?? roleDefault);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (maxSessions: number | null) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/sessions/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxSessions }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Saqlanmadi");
      onSaved(
        `${user.firstName} ${user.lastName}: chegara — ${limitText(json.limit)}` +
          (json.closed > 0 ? `, ortiqcha ${json.closed} ta sessiya tugatildi` : "")
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xatolik");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-sm bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[hsl(var(--foreground))]">Qurilmalar chegarasi</h3>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              {user.firstName} {user.lastName} · {ROLE_LABELS[user.role]}
            </p>
          </div>
          <button onClick={onClose} aria-label="Yopish" className="cursor-pointer text-[hsl(var(--muted-foreground))]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <label className="block text-xs font-semibold text-[hsl(var(--foreground))] space-y-1">
          <span>Bir vaqtda nechta qurilmadan kirishi mumkin (0 — cheklanmagan)</span>
          <input
            type="number"
            min={0}
            max={20}
            value={value}
            onChange={(e) => setValue(Number(e.target.value))}
            className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-normal"
          />
        </label>
        <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
          Rol bo&apos;yicha umumiy qoida: {limitText(roleDefault)}. Ortiqcha faol sessiyalar darhol tugatiladi.
        </p>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex flex-col sm:flex-row justify-end gap-2">
          {user.limitIsCustom && (
            <button
              disabled={saving}
              onClick={() => submit(null)}
              className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold cursor-pointer"
            >
              Umumiy qoidaga qaytarish
            </button>
          )}
          <button
            disabled={saving}
            onClick={() => submit(value)}
            className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Saqlash
          </button>
        </div>
      </div>
    </div>
  );
}
