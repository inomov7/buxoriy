"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, Loader2, Star, MessageSquareQuote } from "lucide-react";
import { cn } from "@/lib/utils";
import { api, errText, fmtDate, Panel, Pill, btnPrimary, btnGhost, inputCls, useStableToast } from "@/components/growth/common";
import { PageHeader } from "@/components/shared/page-header";

interface SurveyRow {
  id: string;
  title: string;
  audience: "ALL" | "GROUP";
  group: string | null;
  parents: boolean;
  isActive: boolean;
  createdAt: string;
  responses: number;
  nps: number | null;
  comments: { text: string; score: number; teacher: string | null; at: string }[];
}

const npsTone = (n: number | null) => (n === null ? "muted" : n >= 50 ? "green" : n >= 0 ? "amber" : "red");

/** So‘rovnomalar: NPS (markazni tavsiya qilish) va ustozlar reytingi, izohlar. */
export function SurveysManager() {
  const toast = useStableToast();
  const [data, setData] = useState<{ surveys: SurveyRow[]; teachers: { id: string; name: string; avg: number; count: number }[] } | null>(null);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState({ title: "Oylik so‘rovnoma", audience: "ALL", groupId: "", parents: false });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api("/api/v1/owner/surveys"));
    } catch (e) {
      toast.error(errText(e));
    }
  }, [toast]);
  useEffect(() => {
    load();
    api<{ id: string; name: string; status: string }[]>("/api/v1/owner/groups")
      .then((g) => setGroups(g.filter((x) => x.status === "ACTIVE")))
      .catch(() => undefined);
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ recipients: number }>("/api/v1/owner/surveys", { method: "POST", json: form });
      toast.success(`So‘rovnoma yuborildi — ${r.recipients} kishiga`);
      load();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const close = async (s: SurveyRow) => {
    try {
      await api(`/api/v1/owner/surveys/${s.id}`, { method: "PATCH", json: { isActive: !s.isActive } });
      load();
    } catch (e) {
      toast.error(errText(e));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="So‘rovnomalar" description="O‘quvchi va ota-onalar markazni tavsiya qiladimi (NPS) va ustozni qanday baholaydi" />
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6">
        <Panel title="Yangi so‘rovnoma" icon={<ClipboardCheck className="w-4 h-4 text-[hsl(var(--primary))]" />}>
          <form onSubmit={create} className="space-y-3">
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="Sarlavha" />
            <div className="flex flex-wrap gap-2 items-center">
              <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} className={cn(inputCls, "w-48")}>
                <option value="ALL">Barcha o‘quvchilar</option>
                <option value="GROUP">Bitta guruh</option>
              </select>
              {form.audience === "GROUP" && (
                <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} className={cn(inputCls, "w-56")}>
                  <option value="">Guruhni tanlang</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              )}
              <label className="inline-flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.parents} onChange={(e) => setForm({ ...form, parents: e.target.checked })} /> Ota-onalar ham
              </label>
              <button disabled={busy} className={cn(btnPrimary, "ml-auto")}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Yuborish
              </button>
            </div>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              Ilovada 3 ta savol chiqadi: markazni do‘stga tavsiya qilasizmi (0–10), ustozingizni baholang (1–5) va izoh.
            </p>
          </form>
        </Panel>

        <Panel title="Ustozlar reytingi" icon={<Star className="w-4 h-4 text-amber-500" />}>
          {!data?.teachers.length ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali baho yo‘q</p>
          ) : (
            <div className="space-y-2">
              {data.teachers.map((t) => (
                <div key={t.id} className="flex items-center justify-between text-sm">
                  <span className="truncate">{t.name}</span>
                  <span className="font-semibold">
                    ★ {t.avg} <span className="text-xs font-normal text-[hsl(var(--muted-foreground))]">({t.count})</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {!data ? (
        <Loader2 className="w-6 h-6 animate-spin" />
      ) : (
        data.surveys.map((s) => (
          <Panel
            key={s.id}
            title={s.title}
            icon={<MessageSquareQuote className="w-4 h-4 text-violet-500" />}
            action={
              <div className="flex items-center gap-2">
                <Pill tone={npsTone(s.nps)}>NPS {s.nps ?? "—"}</Pill>
                <Pill>{s.responses} javob</Pill>
                <button onClick={() => close(s)} className={cn(btnGhost, "h-8")}>
                  {s.isActive ? "Yopish" : "Qayta ochish"}
                </button>
              </div>
            }
          >
            <p className="text-xs text-[hsl(var(--muted-foreground))] mb-3">
              {s.audience === "GROUP" ? `Guruh: ${s.group ?? "—"}` : "Barcha o‘quvchilar"}
              {s.parents ? " va ota-onalar" : ""} · {fmtDate(s.createdAt)} {s.isActive ? "" : "· yopilgan"}
            </p>
            {s.comments.length === 0 ? (
              <p className="text-sm text-[hsl(var(--muted-foreground))]">Izohlar yo‘q</p>
            ) : (
              <div className="space-y-2">
                {s.comments.map((c, i) => (
                  <div key={i} className="rounded-xl bg-[hsl(var(--muted))] p-3 text-sm">
                    <p>«{c.text}»</p>
                    <p className="text-xs text-[hsl(var(--muted-foreground))] mt-1">
                      Baho {c.score}/10{c.teacher ? ` · ustoz: ${c.teacher}` : ""} · {fmtDate(c.at)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        ))
      )}
    </div>
  );
}
