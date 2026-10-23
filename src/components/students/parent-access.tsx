"use client";

import { useCallback, useEffect, useState } from "react";
import { Users, Loader2, KeyRound, Copy, Check } from "lucide-react";

interface ParentInfo {
  parentName: string | null;
  parentPhone: string | null;
  accounts: { id: string; phone: string; firstName: string; lastName: string; lastLoginAt: string | null; isActive: boolean }[];
}

const inputCls =
  "w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]";

/** O‘quvchi kartochkasida: ota-ona ma'lumoti va ilovaga kirish (ota-ona kabineti). */
export function ParentAccess({ studentId }: { studentId: string }) {
  const [info, setInfo] = useState<ParentInfo | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/v1/owner/students/${studentId}/parent`);
    if (!res.ok) return;
    const d: ParentInfo = await res.json();
    setInfo(d);
    setName(d.parentName ?? "");
    setPhone(d.parentPhone ?? "");
  }, [studentId]);
  useEffect(() => {
    load();
  }, [load]);

  const save = async (resetPassword: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/v1/owner/students/${studentId}/parent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, name, resetPassword, sendSms: true }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Xatolik");
      setPassword(d.password);
      setMessage({
        ok: true,
        text: d.password
          ? `Ota-ona hisobi ${d.created ? "yaratildi" : "yangilandi"}${d.sms === "SENT" ? " — parol SMS bilan yuborildi" : ""}`
          : "Ota-ona biriktirildi",
      });
      load();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Xatolik" });
    } finally {
      setBusy(false);
    }
  };

  const account = info?.accounts[0];
  return (
    <div className="space-y-3 pt-4 border-t border-[hsl(var(--border))]">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Users className="w-4 h-4 text-violet-500" />
        Ota-ona kabineti
      </p>
      <p className="text-xs text-[hsl(var(--muted-foreground))]">
        Ota-ona shu raqam bilan ilovaga kirib, farzandining davomati, baholari, to‘lovlari va oylik hisobotini ko‘radi.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ota-ona ismi" className={inputCls} />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Ota-ona telefoni" className={inputCls} />
      </div>
      {account && (
        <p className="text-xs text-[hsl(var(--muted-foreground))]">
          Hisob: {account.phone} · {account.lastLoginAt ? `oxirgi kirish ${new Date(account.lastLoginAt).toLocaleDateString("ru-RU")}` : "hali kirmagan"}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => save(false)}
          disabled={busy || !phone}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-sm font-semibold bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] disabled:opacity-50 cursor-pointer"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          {account ? "Saqlash" : "Ota-ona hisobini yaratish"}
        </button>
        {account && (
          <button
            onClick={() => save(true)}
            disabled={busy}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-sm font-semibold border border-[hsl(var(--border))] disabled:opacity-50 cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            Yangi parol
          </button>
        )}
      </div>
      {password && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-sm">
          <span>
            Login: <b className="font-mono">{phone}</b> · Parol: <b className="font-mono">{password}</b>
          </span>
          <button
            onClick={() => {
              navigator.clipboard.writeText(`Login: ${phone}\nParol: ${password}`);
              setCopied(true);
            }}
            className="p-1.5 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
            aria-label="Nusxa olish"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      )}
      {message && <p className={`text-xs ${message.ok ? "text-emerald-600" : "text-red-600"}`}>{message.text}</p>}
    </div>
  );
}
