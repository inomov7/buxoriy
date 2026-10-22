"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Flame,
  Zap,
  Trophy,
  Target,
  FileText,
  Dumbbell,
  CalendarX,
  Award,
  LineChart as LineIcon,
  Gift,
  Loader2,
  Send,
  Download,
  Plus,
  Phone,
  Layers,
  NotebookPen,
} from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";
import {
  useStableToast,
  api,
  errText,
  fmtDate,
  ago,
  Panel,
  Pill,
  Progress,
  BadgeIcon,
  Avatar,
  inputCls,
  btnPrimary,
  btnGhost,
} from "./common";

interface Badge {
  id: string;
  title: string;
  description: string;
  icon: string;
  earned: boolean;
  progress: number;
}

interface Overview {
  student: {
    id: string;
    name: string;
    phone: string;
    lastLoginAt: string | null;
    referralCode: string | null;
    groups: { id: string; name: string; course: string }[];
  };
  growth: {
    xp: number;
    level: { level: number; current: number; next: number }; // current — darajadagi ball, next — daraja hajmi
    weekXp: number;
    monthXp: number;
    streak: { current: number; best: number; todayDone: boolean };
    badges: Badge[];
    goal: {
      month: string;
      custom: boolean;
      targets: { lessons: number; attendance: number; xp: number };
      progress: { lessons: number; attendance: number; xp: number };
    };
    leaderboard: { studentId: string; name: string; avatar: string | null; xp: number }[];
    rank: number | null;
    groupSize: number;
  };
  report: {
    month: string;
    attendance: { total: number; present: number; late: number; absent: number; percent: number | null; noticesSent: number };
    grades: { count: number; average: number | null };
    homework: { assigned: number; submitted: number; missed: number; averagePercent: number | null };
    practice: { days: number; answered: number; accuracy: number | null };
    xp: number;
  } | null;
  practice: { id: string; day: string; total: number; correct: number; createdAt: string }[];
  cards: { started: number; learned: number };
  absences: { id: string; date: string; reason: string; status: string; createdAt: string }[];
  certificates: { id: string; number: string; courseName: string; level: string | null; score: number | null; issuedAt: string }[];
  placement: {
    id: string;
    courseName: string;
    kind: "START" | "MID" | "END";
    score: number;
    maxScore: number;
    level: string | null;
    note: string | null;
    takenAt: string;
  }[];
  referrals: { id: string; name: string; phone: string; status: string; rewardDays: number | null; createdAt: string }[];
  promos: { id: string; status: string; createdAt: string; promo: { code: string; discountPercent: number | null; bonusDays: number | null } }[];
  notesCount: number;
  xpLog: { id: string; type: string; points: number; note: string | null; createdAt: string }[];
  canEdit: boolean;
}

const TABS = [
  { id: "growth", label: "O'sish", icon: Zap },
  { id: "report", label: "Oylik hisobot", icon: FileText },
  { id: "practice", label: "Mashq", icon: Dumbbell },
  { id: "absences", label: "Kela olmayman", icon: CalendarX },
  { id: "certs", label: "Sertifikatlar", icon: Award },
  { id: "placement", label: "Daraja testi", icon: LineIcon },
  { id: "referrals", label: "Takliflar", icon: Gift },
] as const;
type TabId = (typeof TABS)[number]["id"];

const XP_TYPES: Record<string, string> = {
  ATTENDANCE: "Davomat",
  GRADE: "Baho",
  QUIZ: "Test",
  PRACTICE: "Mashq",
  REFERRAL: "Do'st taklifi",
  MANUAL: "Ustoz bonusi",
};

const KIND_LABELS = { START: "Boshlang'ich", MID: "Oraliq", END: "Yakuniy" } as const;

const REF_STATUS: Record<string, { label: string; tone: "amber" | "sky" | "green" | "red" }> = {
  PENDING: { label: "Kutilmoqda", tone: "amber" },
  ENROLLED: { label: "O'qishga kirdi", tone: "sky" },
  REWARDED: { label: "Mukofotlandi", tone: "green" },
  REJECTED: { label: "Rad etildi", tone: "red" },
};

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * O'quvchining o'sish profili: ball/nishonlar, oylik hisobot, mashqlar,
 * "kela olmayman" xabarlari, sertifikatlar, daraja testlari va takliflar.
 * Direktor, ustoz va operator uchun umumiy (operator — faqat ko'rish).
 */
export function StudentOverview({ studentId, backHref }: { studentId: string; backHref: string }) {
  const toast = useStableToast();
  const [data, setData] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("growth");
  const [month, setMonth] = useState(currentMonth);

  const load = useCallback(async () => {
    try {
      setData(await api<Overview>(`/api/v1/staff/students/${studentId}/overview?month=${month}`));
      setLoadError(null);
    } catch (e) {
      setLoadError(errText(e));
    }
  }, [studentId, month]);

  useEffect(() => {
    load();
  }, [load]);

  if (loadError && !data) {
    return (
      <div className="space-y-4">
        <BackLink href={backHref} />
        <Panel>
          <p className="text-sm text-red-600">{loadError}</p>
        </Panel>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex items-center justify-center py-24 text-[hsl(var(--muted-foreground))]">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  const { student, growth } = data;

  return (
    <div className="space-y-6">
      <BackLink href={backHref} />

      <div className="rounded-3xl p-6 bg-gradient-to-br from-violet-100 via-fuchsia-50 to-amber-50 dark:from-violet-950/60 dark:via-fuchsia-950/30 dark:to-amber-950/20 border border-[hsl(var(--border))]">
        <div className="flex flex-col xl:flex-row xl:items-center gap-5">
          <div className="flex items-center gap-4 flex-1 min-w-0">
            <Avatar name={student.name} size={56} />
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-[hsl(var(--foreground))] truncate">{student.name}</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[hsl(var(--muted-foreground))] mt-1">
                <a href={`tel:${student.phone}`} className="inline-flex items-center gap-1 hover:underline">
                  <Phone className="w-3.5 h-3.5" />
                  {student.phone}
                </a>
                {student.groups.map((g) => (
                  <Pill key={g.id} tone="violet">
                    {g.name}
                  </Pill>
                ))}
                <span>{student.lastLoginAt ? `Ilovaga kirgan: ${ago(student.lastLoginAt)}` : "Ilovaga kirmagan"}</span>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 xl:w-[420px]">
            <HeroStat icon={<Zap className="w-4 h-4 text-violet-500" />} label={`${growth.level.level}-daraja`} value={`${growth.xp} ball`} />
            <HeroStat
              icon={<Flame className="w-4 h-4 text-orange-500" />}
              label={`Rekord: ${growth.streak.best}`}
              value={`${growth.streak.current} kun`}
            />
            <HeroStat
              icon={<Trophy className="w-4 h-4 text-amber-500" />}
              label="Guruhda (hafta)"
              value={growth.rank ? `${growth.rank} / ${growth.groupSize}` : "—"}
            />
          </div>
        </div>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors",
              tab === t.id
                ? "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]"
                : "text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]"
            )}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
            {t.id === "absences" && data.absences.some((a) => a.status === "NEW") && (
              <span className="w-2 h-2 rounded-full bg-red-500" />
            )}
          </button>
        ))}
      </div>

      {tab === "growth" && <GrowthTab data={data} onChanged={load} toast={toast} />}
      {tab === "report" && <ReportTab data={data} month={month} setMonth={setMonth} toast={toast} />}
      {tab === "practice" && <PracticeTab data={data} />}
      {tab === "absences" && <AbsencesTab data={data} onChanged={load} toast={toast} />}
      {tab === "certs" && <CertificatesTab data={data} onChanged={load} toast={toast} />}
      {tab === "placement" && <PlacementTab data={data} onChanged={load} toast={toast} />}
      {tab === "referrals" && <ReferralsTab data={data} />}
    </div>
  );
}

type Toast = ReturnType<typeof useStableToast>;

function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
    >
      <ArrowLeft className="w-4 h-4" />
      O&apos;quvchilar ro&apos;yxati
    </Link>
  );
}

function HeroStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[hsl(var(--card))]/80 border border-[hsl(var(--border))] p-3">
      <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--muted-foreground))]">
        {icon}
        {label}
      </div>
      <div className="text-lg font-bold text-[hsl(var(--foreground))] mt-1 whitespace-nowrap">{value}</div>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl bg-[hsl(var(--muted))]/50 p-3">
      <div className="text-xs text-[hsl(var(--muted-foreground))]">{label}</div>
      <div className="text-xl font-bold text-[hsl(var(--foreground))] mt-0.5">{value}</div>
      {hint && <div className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">{hint}</div>}
    </div>
  );
}

/* ───────────── O'sish ───────────── */

function GrowthTab({ data, onChanged, toast }: { data: Overview; onChanged: () => void; toast: Toast }) {
  const { growth } = data;
  // level.current — shu darajada to'plangan ball, level.next — darajaning hajmi
  const levelProgress = growth.level.next > 0 ? growth.level.current / growth.level.next : 1;
  const earned = growth.badges.filter((b) => b.earned).length;
  const goal = growth.goal;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Panel title="Ball va daraja" icon={<Zap className="w-4 h-4 text-violet-500" />}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Metric label="Jami ball" value={growth.xp} />
            <Metric label="Shu hafta" value={`+${growth.weekXp}`} />
            <Metric label="Shu oy" value={`+${growth.monthXp}`} />
            <Metric label="Bugun mashq" value={growth.streak.todayDone ? "Bajarildi" : "Hali yo'q"} />
          </div>
          <div className="mt-4">
            <div className="flex justify-between text-xs text-[hsl(var(--muted-foreground))] mb-1.5">
              <span>{growth.level.level}-daraja</span>
              <span>
                {growth.level.level + 1}-darajagacha {Math.max(0, growth.level.next - growth.level.current)} ball
              </span>
            </div>
            <Progress value={levelProgress} />
          </div>
        </Panel>

        <Panel
          title={`Nishonlar · ${earned}/${growth.badges.length}`}
          icon={<Award className="w-4 h-4 text-amber-500" />}
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {growth.badges.map((b) => (
              <div
                key={b.id}
                className={cn(
                  "rounded-xl border p-3 transition-opacity",
                  b.earned
                    ? "border-amber-200 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/20"
                    : "border-[hsl(var(--border))] opacity-60"
                )}
                title={b.description}
              >
                <BadgeIcon
                  name={b.icon}
                  className={cn("w-6 h-6", b.earned ? "text-amber-500" : "text-[hsl(var(--muted-foreground))]")}
                />
                <div className="text-sm font-semibold mt-2 text-[hsl(var(--foreground))]">{b.title}</div>
                <div className="text-xs text-[hsl(var(--muted-foreground))] line-clamp-2">{b.description}</div>
                {!b.earned && <Progress value={b.progress} className="mt-2 h-1.5" />}
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Ball tarixi" icon={<Zap className="w-4 h-4 text-violet-500" />}>
          {data.xpLog.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali ball to&apos;planmagan.</p>
          ) : (
            <ul className="divide-y divide-[hsl(var(--border))]">
              {data.xpLog.map((e) => (
                <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <span className="font-medium text-[hsl(var(--foreground))]">{XP_TYPES[e.type] ?? e.type}</span>
                    {e.note && <span className="text-[hsl(var(--muted-foreground))]"> · {e.note}</span>}
                    <div className="text-xs text-[hsl(var(--muted-foreground))]">{fmtDate(e.createdAt, true)}</div>
                  </div>
                  <span className={cn("font-bold", e.points >= 0 ? "text-emerald-600" : "text-red-600")}>
                    {e.points > 0 ? "+" : ""}
                    {e.points}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="space-y-6">
        <Panel
          title={`Oylik maqsad · ${goal.month}`}
          icon={<Target className="w-4 h-4 text-emerald-500" />}
          action={!goal.custom ? <Pill>Standart</Pill> : <Pill tone="green">O&apos;quvchi qo&apos;ygan</Pill>}
        >
          <div className="space-y-3">
            <GoalRow label="Darslar" value={goal.progress.lessons} target={goal.targets.lessons} />
            <GoalRow label="Davomat" value={goal.progress.attendance} target={goal.targets.attendance} suffix="%" />
            <GoalRow label="Ball" value={goal.progress.xp} target={goal.targets.xp} />
          </div>
        </Panel>

        <Panel title="Guruh reytingi (hafta)" icon={<Trophy className="w-4 h-4 text-amber-500" />}>
          {growth.leaderboard.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Guruh yo&apos;q.</p>
          ) : (
            <ol className="space-y-2">
              {growth.leaderboard.map((r, i) => (
                <li
                  key={r.studentId}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm",
                    r.studentId === data.student.id && "bg-violet-50 dark:bg-violet-950/30"
                  )}
                >
                  <span className="w-5 text-center font-bold text-[hsl(var(--muted-foreground))]">{i + 1}</span>
                  <Avatar name={r.name} src={r.avatar} size={28} />
                  <span className="flex-1 truncate text-[hsl(var(--foreground))]">{r.name}</span>
                  <span className="font-semibold text-[hsl(var(--foreground))]">{r.xp}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        {data.canEdit && <XpBonusForm studentId={data.student.id} onDone={onChanged} toast={toast} />}
      </div>
    </div>
  );
}

function GoalRow({ label, value, target, suffix = "" }: { label: string; value: number; target: number; suffix?: string }) {
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-[hsl(var(--muted-foreground))]">{label}</span>
        <span className="font-semibold text-[hsl(var(--foreground))]">
          {value}
          {suffix} / {target}
          {suffix}
        </span>
      </div>
      <Progress value={target > 0 ? value / target : 0} />
    </div>
  );
}

function XpBonusForm({ studentId, onDone, toast }: { studentId: string; onDone: () => void; toast: Toast }) {
  const [points, setPoints] = useState("20");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/api/v1/staff/students/${studentId}/xp`, { method: "POST", json: { points: Number(points), note } });
      toast.success("Ball qo'shildi");
      setNote("");
      onDone();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Rag'bat bali" icon={<Plus className="w-4 h-4 text-violet-500" />}>
      <form onSubmit={submit} className="space-y-2.5">
        <div className="flex gap-1.5">
          {[10, 20, 50].map((p) => (
            <button
              type="button"
              key={p}
              onClick={() => setPoints(String(p))}
              className={cn(btnGhost, "h-8 px-2.5", points === String(p) && "bg-[hsl(var(--muted))]")}
            >
              +{p}
            </button>
          ))}
          <input
            type="number"
            min={-100}
            max={200}
            value={points}
            onChange={(e) => setPoints(e.target.value)}
            className={cn(inputCls, "h-8 w-20")}
            aria-label="Ball"
          />
        </div>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Sabab: darsda faol qatnashdi"
          className={inputCls}
          maxLength={200}
        />
        <button type="submit" disabled={busy || !note.trim()} className={cn(btnPrimary, "w-full")}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Ball berish
        </button>
      </form>
    </Panel>
  );
}

/* ───────────── Oylik hisobot ───────────── */

function ReportTab({
  data,
  month,
  setMonth,
  toast,
}: {
  data: Overview;
  month: string;
  setMonth: (m: string) => void;
  toast: Toast;
}) {
  const r = data.report;
  const [busy, setBusy] = useState(false);
  const [smsText, setSmsText] = useState<string | null>(null);

  const sendSms = async () => {
    setBusy(true);
    try {
      const res = await api<{ sms: string; text: string }>(`/api/v1/staff/students/${data.student.id}/report`, {
        method: "POST",
        json: { month },
      });
      setSmsText(res.text);
      toast.info(`SMS: ${res.sms}`);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Oylik hisobot"
      icon={<FileText className="w-4 h-4 text-violet-500" />}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={month}
            max={currentMonth()}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className={cn(inputCls, "h-9 w-40")}
            aria-label="Oy"
          />
          <a
            href={`/api/v1/staff/students/${data.student.id}/report?month=${month}`}
            target="_blank"
            rel="noreferrer"
            className={btnGhost}
          >
            <Download className="w-4 h-4" />
            PDF
          </a>
          <button onClick={sendSms} disabled={busy} className={btnPrimary}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            SMS yuborish
          </button>
        </div>
      }
    >
      {!r ? (
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Ma&apos;lumot yo&apos;q.</p>
      ) : (
        <div className="space-y-5">
          <ReportGroup title="Davomat">
            <Metric label="Qatnashdi" value={`${r.attendance.present + r.attendance.late} / ${r.attendance.total}`} />
            <Metric label="Davomat" value={r.attendance.percent === null ? "—" : `${r.attendance.percent}%`} />
            <Metric label="Kechikdi / qoldirdi" value={`${r.attendance.late} / ${r.attendance.absent}`} />
            <Metric label="Oldindan ogohlantirdi" value={r.attendance.noticesSent} />
          </ReportGroup>
          <ReportGroup title="O'zlashtirish">
            <Metric label="O'rtacha baho" value={r.grades.average ?? "—"} hint={`${r.grades.count} ta baho`} />
            <Metric label="Vazifalar" value={`${r.homework.submitted} / ${r.homework.assigned}`} hint={`${r.homework.missed} ta topshirilmadi`} />
            <Metric label="Vazifalar natijasi" value={r.homework.averagePercent === null ? "—" : `${r.homework.averagePercent}%`} />
          </ReportGroup>
          <ReportGroup title="Mustaqil mashq">
            <Metric label="Mashq kunlari" value={r.practice.days} />
            <Metric label="Javoblar" value={r.practice.answered} />
            <Metric label="Aniqlik" value={r.practice.accuracy === null ? "—" : `${r.practice.accuracy}%`} />
            <Metric label="To'plangan ball" value={r.xp} />
          </ReportGroup>
          {smsText && (
            <div className="rounded-xl bg-[hsl(var(--muted))]/50 p-3 text-sm whitespace-pre-line text-[hsl(var(--foreground))]">
              <div className="text-xs font-semibold text-[hsl(var(--muted-foreground))] mb-1">SMS matni</div>
              {smsText}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

function ReportGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-violet-600 dark:text-violet-400 mb-2">{title}</h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{children}</div>
    </div>
  );
}

/* ───────────── Mashq ───────────── */

function PracticeTab({ data }: { data: Overview }) {
  const total = data.practice.reduce((s, p) => s + p.total, 0);
  const correct = data.practice.reduce((s, p) => s + p.correct, 0);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <Panel title="Kunlik mashqlar" icon={<Dumbbell className="w-4 h-4 text-violet-500" />} className="lg:col-span-2">
        {data.practice.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">O&apos;quvchi hali kunlik mashq qilmagan.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-xs text-[hsl(var(--muted-foreground))] text-left">
              <tr>
                <th className="py-2 font-semibold">Sana</th>
                <th className="py-2 font-semibold">Javoblar</th>
                <th className="py-2 font-semibold">To&apos;g&apos;ri</th>
                <th className="py-2 font-semibold w-1/3">Aniqlik</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[hsl(var(--border))]">
              {data.practice.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 text-[hsl(var(--foreground))]">{fmtDate(p.createdAt, true)}</td>
                  <td className="py-2">{p.total}</td>
                  <td className="py-2">{p.correct}</td>
                  <td className="py-2">
                    <Progress value={p.total ? p.correct / p.total : 0} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <div className="space-y-6">
        <Panel title="So'z kartochkalari" icon={<Layers className="w-4 h-4 text-sky-500" />}>
          <div className="grid grid-cols-2 gap-3">
            <Metric label="Boshlangan" value={data.cards.started} />
            <Metric label="Yodlangan" value={data.cards.learned} hint="4+ marta to'g'ri" />
          </div>
        </Panel>
        <Panel title="Umumiy" icon={<NotebookPen className="w-4 h-4 text-emerald-500" />}>
          <div className="grid grid-cols-2 gap-3">
            <Metric label="Aniqlik (14 mashq)" value={total ? `${Math.round((correct / total) * 100)}%` : "—"} />
            <Metric label="Konspektlar" value={data.notesCount} />
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ───────────── Kela olmayman ───────────── */

function AbsencesTab({ data, onChanged, toast }: { data: Overview; onChanged: () => void; toast: Toast }) {
  const markSeen = async (id: string) => {
    try {
      await api(`/api/v1/staff/absences/${id}`, { method: "PATCH" });
      onChanged();
    } catch (e) {
      toast.error(errText(e));
    }
  };
  return (
    <Panel title="Darsga kela olmaslik xabarlari" icon={<CalendarX className="w-4 h-4 text-rose-500" />}>
      {data.absences.length === 0 ? (
        <p className="text-sm text-[hsl(var(--muted-foreground))]">Xabarlar yo&apos;q.</p>
      ) : (
        <ul className="divide-y divide-[hsl(var(--border))]">
          {data.absences.map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-3 py-3">
              <div>
                <div className="font-semibold text-sm text-[hsl(var(--foreground))]">{fmtDate(a.date)} darsi</div>
                <p className="text-sm text-[hsl(var(--foreground))] mt-0.5">{a.reason}</p>
                <div className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">Yuborildi: {ago(a.createdAt)}</div>
              </div>
              {a.status === "NEW" ? (
                <button onClick={() => markSeen(a.id)} className={btnGhost}>
                  Ko&apos;rildi
                </button>
              ) : (
                <Pill tone="green">Ko&apos;rilgan</Pill>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ───────────── Sertifikatlar ───────────── */

function CertificatesTab({ data, onChanged, toast }: { data: Overview; onChanged: () => void; toast: Toast }) {
  const [courseName, setCourseName] = useState(data.student.groups[0]?.course ?? "");
  const [level, setLevel] = useState("");
  const [score, setScore] = useState("");
  const [busy, setBusy] = useState(false);

  const issue = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/api/v1/staff/students/${data.student.id}/certificates`, {
        method: "POST",
        json: { courseName, level, score },
      });
      toast.success("Sertifikat berildi — o'quvchiga xabar yuborildi");
      setLevel("");
      setScore("");
      onChanged();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <Panel title="Berilgan sertifikatlar" icon={<Award className="w-4 h-4 text-amber-500" />} className="lg:col-span-2">
        {data.certificates.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali sertifikat berilmagan.</p>
        ) : (
          <ul className="divide-y divide-[hsl(var(--border))]">
            {data.certificates.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <div className="font-semibold text-sm text-[hsl(var(--foreground))]">{c.courseName}</div>
                  <div className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5">
                    {c.number} · {fmtDate(c.issuedAt)}
                    {c.level && ` · ${c.level}`}
                    {c.score != null && ` · ${c.score}%`}
                  </div>
                </div>
                <div className="flex gap-2">
                  <a href={`/verify/${c.number}`} target="_blank" rel="noreferrer" className={btnGhost}>
                    Tekshirish
                  </a>
                  <a href={`/api/v1/staff/certificates/${c.id}/pdf`} target="_blank" rel="noreferrer" className={btnGhost}>
                    <Download className="w-4 h-4" />
                    PDF
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {data.canEdit && (
        <Panel title="Sertifikat berish" icon={<Plus className="w-4 h-4 text-violet-500" />}>
          <form onSubmit={issue} className="space-y-2.5">
            <input value={courseName} onChange={(e) => setCourseName(e.target.value)} placeholder="Kurs nomi" className={inputCls} />
            <input value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Daraja (masalan, A1)" className={inputCls} />
            <input
              type="number"
              min={0}
              max={100}
              value={score}
              onChange={(e) => setScore(e.target.value)}
              placeholder="Yakuniy natija, %"
              className={inputCls}
            />
            <button type="submit" disabled={busy || !courseName.trim()} className={cn(btnPrimary, "w-full")}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />}
              Berish
            </button>
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              PDF&apos;da QR-kod bor — uni skanerlab sertifikat haqiqiyligini tekshirish mumkin.
            </p>
          </form>
        </Panel>
      )}
    </div>
  );
}

/* ───────────── Daraja testi ───────────── */

function PlacementTab({ data, onChanged, toast }: { data: Overview; onChanged: () => void; toast: Toast }) {
  const [form, setForm] = useState({
    courseName: data.student.groups[0]?.course ?? "",
    kind: "START" as "START" | "MID" | "END",
    score: "",
    maxScore: "100",
    level: "",
    note: "",
  });
  const [busy, setBusy] = useState(false);
  const chart = data.placement.map((p) => ({
    label: `${KIND_LABELS[p.kind]} · ${new Date(p.takenAt).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" })}`,
    percent: Math.round((p.score / p.maxScore) * 100),
  }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/api/v1/staff/students/${data.student.id}/placement`, { method: "POST", json: form });
      toast.success("Natija saqlandi");
      setForm((f) => ({ ...f, score: "", level: "", note: "" }));
      onChanged();
    } catch (err) {
      toast.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Panel title="O'sish grafigi" icon={<LineIcon className="w-4 h-4 text-violet-500" />}>
          {chart.length === 0 ? (
            <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali test natijasi kiritilmagan.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} unit="%" />
                  <Tooltip
                    formatter={(v) => [`${v}%`, "Natija"]}
                    contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))" }}
                  />
                  <Line type="monotone" dataKey="percent" stroke="#8b5cf6" strokeWidth={3} dot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
        {data.placement.length > 0 && (
          <Panel title="Natijalar">
            <ul className="divide-y divide-[hsl(var(--border))]">
              {[...data.placement].reverse().map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div>
                    <span className="font-semibold text-[hsl(var(--foreground))]">{KIND_LABELS[p.kind]}</span>
                    <span className="text-[hsl(var(--muted-foreground))]"> · {p.courseName}</span>
                    {p.note && <div className="text-xs text-[hsl(var(--muted-foreground))]">{p.note}</div>}
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-[hsl(var(--foreground))]">
                      {p.score}/{p.maxScore} · {Math.round((p.score / p.maxScore) * 100)}%
                    </div>
                    <div className="text-xs text-[hsl(var(--muted-foreground))]">
                      {p.level && `${p.level} · `}
                      {fmtDate(p.takenAt)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
      {data.canEdit && (
        <Panel title="Natija kiritish" icon={<Plus className="w-4 h-4 text-violet-500" />}>
          <form onSubmit={submit} className="space-y-2.5">
            <input
              value={form.courseName}
              onChange={(e) => setForm({ ...form, courseName: e.target.value })}
              placeholder="Kurs"
              className={inputCls}
            />
            <select
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value as typeof form.kind })}
              className={inputCls}
              aria-label="Test turi"
            >
              {Object.entries(KIND_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v} test
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                value={form.score}
                onChange={(e) => setForm({ ...form, score: e.target.value })}
                placeholder="Ball"
                className={inputCls}
              />
              <input
                type="number"
                min={1}
                value={form.maxScore}
                onChange={(e) => setForm({ ...form, maxScore: e.target.value })}
                placeholder="Maks."
                className={inputCls}
              />
            </div>
            <input value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} placeholder="Daraja (A1, B1...)" className={inputCls} />
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Izoh" className={inputCls} />
            <button type="submit" disabled={busy || form.score === ""} className={cn(btnPrimary, "w-full")}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Saqlash
            </button>
          </form>
        </Panel>
      )}
    </div>
  );
}

/* ───────────── Takliflar ───────────── */

function ReferralsTab({ data }: { data: Overview }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Panel
        title="Taklif qilgan do'stlari"
        icon={<Gift className="w-4 h-4 text-rose-500" />}
        action={data.student.referralCode ? <Pill tone="violet">Kod: {data.student.referralCode}</Pill> : null}
      >
        {data.referrals.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Hali hech kimni taklif qilmagan.</p>
        ) : (
          <ul className="divide-y divide-[hsl(var(--border))]">
            {data.referrals.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <div className="font-semibold text-[hsl(var(--foreground))]">{r.name}</div>
                  <div className="text-xs text-[hsl(var(--muted-foreground))]">
                    {r.phone} · {fmtDate(r.createdAt)}
                  </div>
                </div>
                <Pill tone={REF_STATUS[r.status]?.tone ?? "amber"}>
                  {REF_STATUS[r.status]?.label ?? r.status}
                  {r.rewardDays ? ` · +${r.rewardDays} kun` : ""}
                </Pill>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Promokodlar" icon={<Gift className="w-4 h-4 text-violet-500" />}>
        {data.promos.length === 0 ? (
          <p className="text-sm text-[hsl(var(--muted-foreground))]">Promokod ishlatilmagan.</p>
        ) : (
          <ul className="divide-y divide-[hsl(var(--border))]">
            {data.promos.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <div className="font-mono font-semibold text-[hsl(var(--foreground))]">{p.promo.code}</div>
                  <div className="text-xs text-[hsl(var(--muted-foreground))]">
                    {[p.promo.discountPercent && `-${p.promo.discountPercent}%`, p.promo.bonusDays && `+${p.promo.bonusDays} kun`]
                      .filter(Boolean)
                      .join(" · ")}{" "}
                    · {fmtDate(p.createdAt)}
                  </div>
                </div>
                <Pill tone={p.status === "APPLIED" ? "green" : "amber"}>{p.status === "APPLIED" ? "Qo'llangan" : "Kutilmoqda"}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
