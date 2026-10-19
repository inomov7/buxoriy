"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Loader2,
  Megaphone,
  MessageSquareText,
  Send,
  Smartphone,
  XCircle,
  MinusCircle,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";

interface Overview {
  channels: { push: boolean; sms: boolean; registeredDevices: number };
  groups: { id: string; name: string; students: number }[];
  announcements: {
    id: string;
    title: string;
    body: string;
    audience: string;
    channels: string[];
    recipients: number;
    pushSent: number;
    smsSent: number;
    author: string;
    createdAt: string;
  }[];
  smsLogs: {
    id: string;
    phone: string;
    message: string;
    purpose: string;
    status: "SENT" | "FAILED" | "SKIPPED";
    error: string | null;
    createdAt: string;
  }[];
}

const PURPOSE_LABEL: Record<string, string> = {
  credentials: "Login/parol",
  announcement: "E'lon",
  manual: "Qo'lda",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("uz-UZ", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AnnouncementsPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [groupId, setGroupId] = useState("");
  const [viaApp, setViaApp] = useState(true);
  const [viaSms, setViaSms] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [tab, setTab] = useState<"history" | "sms">("history");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/owner/announcements");
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const audienceCount = groupId
    ? data?.groups.find((g) => g.id === groupId)?.students ?? 0
    : data?.groups.reduce((sum, g) => sum + g.students, 0) ?? 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim() || sending) return;
    if (viaSms && !confirm(`${audienceCount} ta o'quvchiga SMS yuboriladi. Davom etasizmi?`)) return;
    setSending(true);
    setResult(null);
    try {
      const res = await fetch("/api/v1/owner/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, groupId: groupId || null, app: viaApp, sms: viaSms }),
      });
      const json = await res.json();
      if (!res.ok) {
        setResult({ ok: false, text: json.error || "Yuborishda xatolik" });
      } else {
        const parts = [`${json.recipients} ta o'quvchiga yuborildi`];
        if (viaApp) parts.push(json.pushConfigured ? `${json.pushSent} ta qurilmaga push` : "push sozlanmagan — faqat ilova ichida");
        if (viaSms) parts.push(json.smsConfigured ? `${json.smsSent} ta SMS` : "SMS sozlanmagan");
        setResult({ ok: true, text: parts.join(" · ") });
        setTitle("");
        setBody("");
        load();
      }
    } catch {
      setResult({ ok: false, text: "Server bilan bog'lanib bo'lmadi" });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="E'lonlar va SMS"
        description="O'quvchilarga mobil ilova (push) va SMS orqali xabar yuborish"
      />

      {/* Kanallar holati */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ChannelCard
          icon={<BellRing className="w-5 h-5" />}
          title="Push bildirishnomalar"
          ok={data?.channels.push}
          okText="Firebase ulangan"
          offText="FIREBASE_* sozlamalari kiritilmagan"
          loading={loading}
        />
        <ChannelCard
          icon={<MessageSquareText className="w-5 h-5" />}
          title="SMS (Eskiz.uz)"
          ok={data?.channels.sms}
          okText="Eskiz ulangan"
          offText="ESKIZ_EMAIL / ESKIZ_PASSWORD kiritilmagan"
          loading={loading}
        />
        <div className="p-4 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-500/10 text-violet-600 flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">Ro&apos;yxatdan o&apos;tgan qurilmalar</p>
            <p className="text-lg font-bold text-[hsl(var(--foreground))]">
              {loading ? "…" : data?.channels.registeredDevices ?? 0}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Yangi e'lon */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 p-5 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[hsl(var(--primary))]" />
            <h2 className="font-bold text-[hsl(var(--foreground))]">Yangi e&apos;lon</h2>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[hsl(var(--foreground))]">Kimga</span>
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
            >
              <option value="">Barcha o&apos;quvchilar</option>
              {data?.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.students} o&apos;quvchi)
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[hsl(var(--foreground))]">Sarlavha</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              placeholder="Masalan: Ertangi dars bekor qilindi"
              className="w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[hsl(var(--foreground))]">Matn</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={1000}
              rows={5}
              placeholder="E'lon matni..."
              className="w-full p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm outline-none focus:ring-2 focus:ring-[hsl(var(--ring))] resize-none"
            />
            <span className="block text-right text-[10px] text-[hsl(var(--muted-foreground))]">
              {body.length}/1000{viaSms && ` · SMS ≈ ${Math.max(1, Math.ceil((title.length + body.length + 1) / 160))} qism`}
            </span>
          </label>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-[hsl(var(--foreground))]">Kanallar</span>
            <Toggle checked={viaApp} onChange={setViaApp} label="Mobil ilova + push" />
            <Toggle checked={viaSms} onChange={setViaSms} label="SMS (pullik)" />
          </div>

          {result && (
            <div
              className={`text-xs p-3 rounded-xl border ${
                result.ok
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/10 border-red-500/30 text-red-600"
              }`}
            >
              {result.text}
            </div>
          )}

          <button
            type="submit"
            disabled={sending || !title.trim() || !body.trim() || (!viaApp && !viaSms)}
            className="w-full h-11 rounded-xl gradient-primary text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{audienceCount} ta o&apos;quvchiga yuborish</span>
          </button>
        </form>

        {/* Tarix */}
        <div className="lg:col-span-3 p-5 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-4">
          <div className="flex gap-2">
            {(["history", "sms"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                  tab === t
                    ? "bg-[hsl(var(--primary))] text-white"
                    : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
                }`}
              >
                {t === "history" ? "E'lonlar tarixi" : "SMS jurnali"}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="w-6 h-6 animate-spin text-[hsl(var(--primary))]" />
            </div>
          ) : tab === "history" ? (
            data?.announcements.length ? (
              <ul className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {data.announcements.map((a) => (
                  <li key={a.id} className="p-3.5 rounded-xl border border-[hsl(var(--border))] space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-sm text-[hsl(var(--foreground))]">{a.title}</p>
                      <span className="text-[10px] text-[hsl(var(--muted-foreground))] shrink-0">
                        {formatDate(a.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] whitespace-pre-wrap">{a.body}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-semibold">
                      <Chip>{a.audience}</Chip>
                      <Chip>{a.recipients} qabul qiluvchi</Chip>
                      {a.channels.includes("app") && <Chip>Push: {a.pushSent}</Chip>}
                      {a.channels.includes("sms") && <Chip>SMS: {a.smsSent}</Chip>}
                      <Chip>{a.author}</Chip>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text="Hali e'lon yuborilmagan" />
            )
          ) : data?.smsLogs.length ? (
            <div className="overflow-x-auto max-h-[560px]">
              <table className="w-full text-xs">
                <thead className="text-left text-[hsl(var(--muted-foreground))]">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Holat</th>
                    <th className="py-2 pr-3 font-semibold">Raqam</th>
                    <th className="py-2 pr-3 font-semibold">Turi</th>
                    <th className="py-2 pr-3 font-semibold">Matn</th>
                    <th className="py-2 font-semibold">Vaqt</th>
                  </tr>
                </thead>
                <tbody>
                  {data.smsLogs.map((l) => (
                    <tr key={l.id} className="border-t border-[hsl(var(--border))] align-top">
                      <td className="py-2 pr-3">
                        <SmsStatus status={l.status} error={l.error} />
                      </td>
                      <td className="py-2 pr-3 font-mono whitespace-nowrap">{l.phone}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{PURPOSE_LABEL[l.purpose] ?? l.purpose}</td>
                      <td className="py-2 pr-3 max-w-[260px] truncate" title={l.message}>
                        {l.message}
                      </td>
                      <td className="py-2 whitespace-nowrap text-[hsl(var(--muted-foreground))]">
                        {formatDate(l.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty text="SMS yuborilmagan" />
          )}
        </div>
      </div>
    </div>
  );
}

function ChannelCard({
  icon,
  title,
  ok,
  okText,
  offText,
  loading,
}: {
  icon: React.ReactNode;
  title: string;
  ok?: boolean;
  okText: string;
  offText: string;
  loading: boolean;
}) {
  return (
    <div className="p-4 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] flex items-center gap-3">
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center ${
          ok ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600"
        }`}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-[hsl(var(--muted-foreground))]">{title}</p>
        <p className={`text-sm font-bold truncate ${ok ? "text-emerald-600" : "text-amber-600"}`}>
          {loading ? "…" : ok ? okText : offText}
        </p>
      </div>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center justify-between p-3 rounded-xl border border-[hsl(var(--border))] cursor-pointer">
      <span className="text-sm text-[hsl(var(--foreground))]">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 accent-[hsl(var(--primary))]"
      />
    </label>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="px-2 py-0.5 rounded-full bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]">
      {children}
    </span>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="text-sm text-center text-[hsl(var(--muted-foreground))] py-12">{text}</p>;
}

function SmsStatus({ status, error }: { status: "SENT" | "FAILED" | "SKIPPED"; error: string | null }) {
  if (status === "SENT") {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5" /> Yuborildi
      </span>
    );
  }
  if (status === "SKIPPED") {
    return (
      <span className="inline-flex items-center gap-1 text-amber-600 font-semibold" title={error ?? ""}>
        <MinusCircle className="w-3.5 h-3.5" /> Sozlanmagan
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-red-600 font-semibold" title={error ?? ""}>
      <XCircle className="w-3.5 h-3.5" /> Xato
    </span>
  );
}
