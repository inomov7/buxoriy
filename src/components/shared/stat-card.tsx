"use client";

import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string | number;
  change?: number;
  changeLabel?: string;
  icon: LucideIcon;
  iconColor?: string;
  iconBg?: string;
  className?: string;
}

export function StatCard({
  title,
  value,
  change,
  changeLabel,
  icon: Icon,
  iconColor = "text-[hsl(var(--primary))]",
  iconBg = "bg-[hsl(var(--primary)/0.1)]",
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "p-3 sm:p-5 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] card-hover min-w-0",
        className
      )}
    >
      <div className="flex items-start justify-between mb-2 sm:mb-3">
        <div className={cn("w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center", iconBg)}>
          <Icon className={cn("w-5 h-5", iconColor)} />
        </div>
        {change !== undefined && (
          <span
            className={cn(
              "text-xs font-semibold px-2 py-1 rounded-lg",
              change >= 0
                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                : "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
            )}
          >
            {change >= 0 ? "+" : ""}
            {change}%
          </span>
        )}
      </div>
      <p className="text-xl sm:text-2xl font-bold text-[hsl(var(--foreground))] mb-0.5 sm:mb-1 truncate">{value}</p>
      <p className="text-xs sm:text-sm text-[hsl(var(--muted-foreground))]">
        {title}
        {changeLabel && (
          <span className="text-xs ml-1">({changeLabel})</span>
        )}
      </p>
    </div>
  );
}
