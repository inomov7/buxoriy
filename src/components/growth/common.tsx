"use client";

import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/shared/toast";
import {
  Star,
  Trophy,
  Flame,
  Zap,
  GraduationCap,
  Medal,
  CheckCircle2,
  Dumbbell,
  Layers,
  CalendarCheck,
  Users,
  Award,
} from "lucide-react";

/** JSON so'rov: xatoda server matnini tashlaydi. */
export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "Content-Type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Xatolik yuz berdi");
  return data as T;
}

/** useToast qiymati har bildirishnomada yangilanadi — hook bog'liqliklari uchun barqaror o'ram. */
export function useStableToast() {
  const toast = useToast();
  const ref = useRef(toast);
  useEffect(() => {
    ref.current = toast;
  });
  return useMemo(
    () => ({
      success: (m: string) => ref.current.success(m),
      error: (m: string) => ref.current.error(m),
      info: (m: string) => ref.current.info(m),
    }),
    []
  );
}

export const errText = (e: unknown) => (e instanceof Error ? e.message : "Xatolik yuz berdi");

export function fmtDate(iso: string, withTime = false) {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function ago(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "hozir";
  if (min < 60) return `${min} daq. oldin`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} soat oldin`;
  const d = Math.floor(h / 24);
  return d < 30 ? `${d} kun oldin` : fmtDate(iso);
}

export function Panel({
  title,
  icon,
  action,
  children,
  className,
}: {
  title?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="flex items-center gap-2 font-semibold text-[hsl(var(--foreground))]">
            {icon}
            {title}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Pill({ children, tone = "muted" }: { children: React.ReactNode; tone?: keyof typeof TONES }) {
  return <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold", TONES[tone])}>{children}</span>;
}

const TONES = {
  muted: "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]",
  green: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
  amber: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  red: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  violet: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
  sky: "bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-300",
};

export const inputCls =
  "w-full h-10 px-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]";

export const btnCls =
  "inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors";
export const btnPrimary = cn(btnCls, "bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))] hover:opacity-90");
export const btnGhost = cn(btnCls, "border border-[hsl(var(--border))] text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]");

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-2 rounded-full bg-[hsl(var(--muted))] overflow-hidden", className)}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400"
        style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }}
      />
    </div>
  );
}

const BADGE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  star: Star,
  trophy: Trophy,
  fire: Flame,
  bolt: Zap,
  school: GraduationCap,
  medal: Medal,
  check: CheckCircle2,
  dumbbell: Dumbbell,
  cards: Layers,
  calendar: CalendarCheck,
  users: Users,
};

export function BadgeIcon({ name, className }: { name: string; className?: string }) {
  const Icon = BADGE_ICONS[name] ?? Award;
  return <Icon className={className} />;
}

export function Avatar({ name, src, size = 36 }: { name: string; src?: string | null; size?: number }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className="rounded-full object-cover shrink-0" style={{ width: size, height: size }} />
  ) : (
    <span
      className="rounded-full shrink-0 inline-flex items-center justify-center bg-violet-100 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300 text-xs font-bold"
      style={{ width: size, height: size }}
    >
      {initials}
    </span>
  );
}
