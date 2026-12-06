"use client";

import { useCallback, useEffect, useState } from "react";
import {
  KeyRound,
  Copy,
  Check,
  Send,
  LogOut,
  Lock,
  Unlock,
  Loader2,
  ShieldCheck,
  MessageSquare,
  Pencil,
  History,
} from "lucide-react";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { AppNotConnected } from "@/components/shared/app-not-connected";
import { APP_NOT_CONNECTED_TEXT, MOBILE_APP_CONNECTED } from "@/lib/app-status";
import { ParentAccess } from "@/components/students/parent-access";
import { StudentDiscount } from "@/components/students/student-discount";

interface Account {
  id: string;
  firstName: string;
  lastName: string;
  login: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  notes: string | null;
  birthDate: string | null;
  smsHistory: { id: string; purpose: string; status: string; createdAt: string; error: string | null }[];
  events: { id: string; action: string; createdAt: string; userAgent: string | null }[];
}

type Pending = "reset_sms" | "reset" | "logout_all" | "block" | null;

const EVENT_LABELS: Record<string, string> = {
  LOGIN: "Tizimga kirdi",
  PASSWORD_RESET: "Parolni SMS orqali tikladi",
  PASSWORD_CHANGE: "Parolni o'zi almashtirdi",
  STUDENT_PASSWORD_RESET: "Admin yangi parol berdi",
  STUDENT_LOGOUT_ALL: "Barcha qurilmalardan chiqarildi",
  STUDENT_BLOCK: "Hisob bloklandi",
  STUDENT_UNBLOCK: "Hisob faollashtirildi",
};

const SMS_LABELS: Record<string, string> = {
  credentials: "Login va parol",
  password_reset: "Yangi parol",
  login_info: "Login eslatmasi",
};

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("uz-UZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function smsText(status: string | null | undefined) {
  if (status === "sent") return "SMS yuborildi";
  if (status === "skipped") return "SMS xizmati sozlanmagan — ma'lumotni qo'lda yetkazing";
  if (status === "failed") return "SMS yuborilmadi — qayta urinib ko'ring";
  return null;
}

/**
 * O'quvchi hisobini boshqarish: login, yangi parol berish (SMS bilan),
 * barcha qurilmalardan chiqarish, bloklash va ma'lumotlarni tahrirlash.
 * Joriy parol ko'rsatilmaydi — u xavfsizlik uchun faqat xesh ko'rinishida saqlanadi.
 */
export function StudentAccountModal({
  studentId,
  onClose,
  onChanged,
}: {
  studentId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [newPassword, setNewPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ firstName: "", lastName: "", phone: "", notes: "", birthDate: "" });

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/owner/students/${studentId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Yuklab bo'lmadi");
      setAccount(data);
      setForm({ firstName: data.firstName, lastName: data.lastName, phone: data.login, notes: data.notes ?? "", birthDate: data.birthDate ?? "" });
    } catch (e) {
      setMessage({ type: "error", text: e instanceof Error ? e.message : "Xatolik" });
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    // Birinchi yuklash — setState faqat so'rov tugagach (asinxron) chaqiriladi
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(action);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/owner/students/${studentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Amal bajarilmadi");
      return data;
    } catch (e) {
      setMessage({ type: "error", text: e instanceof Error ? e.message : "Xatolik" });
      return null;
    } finally {
      setBusy(null);
    }
  };

  // Login/parol faqat mobil ilovaga kirish uchun — ilova ulanmaguncha bu amallar ishlamaydi
  const appOnly = (fn: () => void) => () => {
    if (!MOBILE_APP_CONNECTED) {
      setMessage({ type: "error", text: `${APP_NOT_CONNECTED_TEXT}. Login va parol ilova ulangach ishlaydi.` });
      return;
    }
    fn();
  };

  const copy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const confirmPending = async () => {
    const current = pending;
    setPending(null);
    if (current === "reset" || current === "reset_sms") {
      const data = await act("reset_password", { sendSms: current === "reset_sms" });
      if (data) {
        setNewPassword(data.password);
        const sms = smsText(data.sms);
        setMessage({
          type: data.sms === "failed" ? "error" : "success",
          text: `Yangi parol yaratildi. O'quvchi barcha qurilmalardan chiqarildi.${sms ? ` ${sms}.` : ""}`,
        });
        load();
      }
    } else if (current === "logout_all") {
      const data = await act("logout_all");
      if (data) {
        setMessage({ type: "success", text: "O'quvchi barcha qurilmalardan chiqarildi" });
        load();
      }
    } else if (current === "block" && account) {
      const data = await act("set_active", { isActive: !account.isActive });
      if (data) {
        setMessage({ type: "success", text: data.isActive ? "Hisob faollashtirildi" : "Hisob bloklandi" });
        load();
        onChanged();
      }
    }
  };

  const sendLogin = async () => {
    const data = await act("send_login");
    if (data) {
      setMessage({ type: data.sms === "sent" ? "success" : "error", text: smsText(data.sms) ?? "SMS yuborildi" });
      load();
    }
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const data = await act("update", form);
    if (data) {
      setEditing(false);
      setMessage({ type: "success", text: "Ma'lumotlar saqlandi" });
      load();
      onChanged();
    }
  };

  const confirmCopy: Record<Exclude<Pending, null>, { title: string; description: string; confirm: string }> = {
    reset_sms: {
      title: "Yangi parol va SMS",
      description:
        "Yangi parol yaratiladi va o'quvchi telefoniga SMS qilinadi. Eski parol ishlamay qoladi, o'quvchi barcha qurilmalardan chiqariladi.",
      confirm: "Ha, yangi parol yuborish",
    },
    reset: {
      title: "Yangi parol yaratish",
      description:
        "Yangi parol yaratiladi va faqat sizga ko'rsatiladi. Eski parol ishlamay qoladi, o'quvchi barcha qurilmalardan chiqariladi.",
      confirm: "Ha, yangi parol yaratish",
    },
    logout_all: {
      title: "Barcha qurilmalardan chiqarish",
      description: "O'quvchi barcha telefonlardan chiqariladi va qayta login qilishi kerak bo'ladi. Parol o'zgarmaydi.",
      confirm: "Ha, chiqarish",
    },
    block: {
      title: account?.isActive ? "Hisobni bloklash" : "Hisobni faollashtirish",
      description: account?.isActive
        ? "O'quvchi ilovaga kira olmaydi va barcha qurilmalardan chiqariladi. Ma'lumotlari saqlanib qoladi."
        : "O'quvchi yana ilovaga kira oladi.",
      confirm: account?.isActive ? "Ha, bloklash" : "Ha, faollashtirish",
    },
  };

  const btn =
    "w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 text-left";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl max-h-[92vh] overflow-y-auto">
        {/* Sarlavha */}
        <div className="flex items-center justify-between p-5 border-b border-[hsl(var(--border))]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-950/50 text-violet-600 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[hsl(var(--foreground))]">
                {account ? `${account.firstName} ${account.lastName}` : "O'quvchi hisobi"}
              </h3>
              <p className="text-xs text-[hsl(var(--muted-foreground))]">Login, parol va kirish xavfsizligi</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Yopish"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))] cursor-pointer"
          >
            ✕
          </button>
        </div>

        {loading ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" />
          </div>
        ) : account ? (
          <div className="p-5 space-y-5">
            {message && (
              <div
                className={`p-3 rounded-xl text-xs font-medium ${
                  message.type === "success"
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
                    : "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20"
                }`}
              >
                {message.text}
              </div>
            )}

            {/* Kirish ma'lumotlari */}
            <div className="p-4 rounded-xl bg-[hsl(var(--muted))] border border-[hsl(var(--border))] space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wide text-[hsl(var(--muted-foreground))]">Login</div>
                  <div className="font-mono text-sm font-bold text-[hsl(var(--foreground))]">{account.login}</div>
                </div>
                <button
                  onClick={() => copy(account.login, "login")}
                  className="p-2 rounded-lg hover:bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))] cursor-pointer"
                  title="Nusxalash"
                >
                  {copied === "login" ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>

              <div className="pt-3 border-t border-[hsl(var(--border))]">
                <div className="text-[11px] uppercase tracking-wide text-[hsl(var(--muted-foreground))]">Parol</div>
                {newPassword ? (
                  <div className="mt-1 flex items-center justify-between gap-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800">
                    <span className="font-mono text-base font-bold tracking-wider text-amber-800 dark:text-amber-300">
                      {newPassword}
                    </span>
                    <button
                      onClick={() => copy(newPassword, "password")}
                      className="flex items-center gap-1 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                    >
                      {copied === "password" ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      Nusxalash
                    </button>
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))] leading-relaxed">
                    Joriy parol xavfsizlik uchun shifrlangan holda saqlanadi va uni hech kim (admin ham) ko&apos;ra
                    olmaydi. O&apos;quvchi parolni unutgan bo&apos;lsa — quyida yangi parol yarating.
                  </p>
                )}
                {newPassword && (
                  <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                    Bu parol faqat hozir ko&apos;rsatiladi — oynani yopishdan oldin nusxalab oling.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[hsl(var(--border))] text-xs">
                <div>
                  <div className="text-[hsl(var(--muted-foreground))]">Holat</div>
                  <div className={`font-semibold ${account.isActive ? "text-emerald-600" : "text-red-600"}`}>
                    {account.isActive ? "Faol" : "Bloklangan"}
                  </div>
                </div>
                <div>
                  <div className="text-[hsl(var(--muted-foreground))]">Oxirgi kirish</div>
                  <div className="font-semibold text-[hsl(var(--foreground))]">
                    {account.lastLoginAt ? fmtDate(account.lastLoginAt) : "Hali kirmagan"}
                  </div>
                </div>
              </div>
            </div>

            {/* Amallar */}
            <div className="grid sm:grid-cols-2 gap-2">
              <button
                disabled={!!busy}
                onClick={appOnly(() => setPending("reset_sms"))}
                className={`${btn} bg-violet-600 hover:bg-violet-700 border-violet-600 text-white`}
              >
                {busy === "reset_password" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Yangi parol + SMS yuborish
              </button>
              <button
                disabled={!!busy}
                onClick={appOnly(() => setPending("reset"))}
                className={`${btn} border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]`}
              >
                <KeyRound className="w-4 h-4" />
                Yangi parol (SMS&apos;siz)
              </button>
              <button
                disabled={!!busy}
                onClick={appOnly(sendLogin)}
                className={`${btn} border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]`}
              >
                {busy === "send_login" ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
                Loginni SMS qilish
              </button>
              <button
                disabled={!!busy}
                onClick={appOnly(() => setPending("logout_all"))}
                className={`${btn} border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]`}
              >
                <LogOut className="w-4 h-4" />
                Barcha qurilmalardan chiqarish
              </button>
              <button
                disabled={!!busy}
                onClick={() => setEditing((v) => !v)}
                className={`${btn} border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]`}
              >
                <Pencil className="w-4 h-4" />
                Ma&apos;lumotlarni tahrirlash
              </button>
              <button
                disabled={!!busy}
                onClick={() => setPending("block")}
                className={`${btn} ${
                  account.isActive
                    ? "border-red-300 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    : "border-emerald-300 dark:border-emerald-900 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                }`}
              >
                {account.isActive ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                {account.isActive ? "Hisobni bloklash" : "Hisobni faollashtirish"}
              </button>
            </div>

            {editing && (
              <form onSubmit={saveEdit} className="p-4 rounded-xl border border-[hsl(var(--border))] space-y-3">
                <div className="grid sm:grid-cols-2 gap-3">
                  {(
                    [
                      ["firstName", "Ism"],
                      ["lastName", "Familiya"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="text-xs font-semibold text-[hsl(var(--foreground))] space-y-1">
                      <span>{label}</span>
                      <input
                        value={form[key]}
                        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                        className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-normal"
                      />
                    </label>
                  ))}
                </div>
                <label className="block text-xs font-semibold text-[hsl(var(--foreground))] space-y-1">
                  <span>Telefon (login)</span>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-mono font-normal"
                  />
                  <span className="block font-normal text-[11px] text-[hsl(var(--muted-foreground))]">
                    Raqam o&apos;zgarsa, o&apos;quvchi yangi raqam bilan qayta kirishi kerak bo&apos;ladi.
                  </span>
                </label>
                <label className="block text-xs font-semibold text-[hsl(var(--foreground))] space-y-1">
                  <span>Tug&apos;ilgan sana (tabrik uchun)</span>
                  <input
                    type="date"
                    value={form.birthDate}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setForm((f) => ({ ...f, birthDate: e.target.value }))}
                    className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-normal"
                  />
                </label>
                <label className="block text-xs font-semibold text-[hsl(var(--foreground))] space-y-1">
                  <span>Izoh (faqat xodimlar ko&apos;radi)</span>
                  <textarea
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    rows={2}
                    className="w-full px-3 py-2 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-normal"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-4 py-2 rounded-xl border border-[hsl(var(--border))] text-xs font-semibold cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={busy === "update"}
                    className="px-4 py-2 rounded-xl bg-[hsl(var(--primary))] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {busy === "update" && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Saqlash
                  </button>
                </div>
              </form>
            )}

            {/* Tarix */}
            {(account.events.length > 0 || account.smsHistory.length > 0) && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[hsl(var(--foreground))] flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" /> Hisob tarixi
                </h4>
                <ul className="rounded-xl border border-[hsl(var(--border))] divide-y divide-[hsl(var(--border))] text-xs">
                  {[
                    ...account.events.map((e) => ({
                      id: e.id,
                      at: e.createdAt,
                      text: EVENT_LABELS[e.action] ?? e.action,
                      ok: true,
                    })),
                    ...account.smsHistory.map((s) => ({
                      id: s.id,
                      at: s.createdAt,
                      text: `SMS: ${SMS_LABELS[s.purpose] ?? s.purpose} — ${
                        s.status === "SENT" ? "yuborildi" : s.status === "SKIPPED" ? "sozlanmagan" : "xato"
                      }`,
                      ok: s.status === "SENT",
                    })),
                  ]
                    .sort((a, b) => b.at.localeCompare(a.at))
                    .slice(0, 8)
                    .map((row) => (
                      <li key={row.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className={row.ok ? "text-[hsl(var(--foreground))]" : "text-red-600"}>{row.text}</span>
                        <span className="text-[hsl(var(--muted-foreground))] shrink-0">{fmtDate(row.at)}</span>
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {MOBILE_APP_CONNECTED ? <ParentAccess studentId={studentId} /> : <AppNotConnected compact />}
            <StudentDiscount studentId={studentId} />
            <a
              href={`/api/v1/owner/contracts/${studentId}`}
              target="_blank"
              rel="noreferrer"
              className="block text-center h-10 leading-10 rounded-xl border border-[hsl(var(--border))] text-sm font-medium hover:bg-[hsl(var(--muted))]"
            >
              Shartnoma (PDF)
            </a>

            <p className="flex items-start gap-1.5 text-[11px] text-[hsl(var(--muted-foreground))]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-px" />
              Barcha amallar faoliyat tarixiga (audit log) yoziladi.
            </p>
          </div>
        ) : (
          <div className="p-8 text-center text-sm text-red-600">{message?.text ?? "O'quvchi topilmadi"}</div>
        )}
      </div>

      {pending && (
        <ConfirmModal
          isOpen
          onClose={() => setPending(null)}
          onConfirm={confirmPending}
          title={confirmCopy[pending].title}
          description={confirmCopy[pending].description}
          confirmText={confirmCopy[pending].confirm}
          cancelText="Bekor qilish"
          variant={pending === "block" && account?.isActive ? "danger" : "primary"}
        />
      )}
    </div>
  );
}
