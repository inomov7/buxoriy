"use client";

import { cn } from "@/lib/utils";
import { FileX } from "lucide-react";

interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title = "Ma'lumot topilmadi",
  description = "Hozircha ma'lumot mavjud emas.",
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center py-16 px-4", className)}>
      <div className="w-16 h-16 rounded-2xl bg-[hsl(var(--muted))] flex items-center justify-center mb-4">
        {icon || <FileX className="w-8 h-8 text-[hsl(var(--muted-foreground))]" />}
      </div>
      <h3 className="text-lg font-semibold text-[hsl(var(--foreground))] mb-1">{title}</h3>
      <p className="text-sm text-[hsl(var(--muted-foreground))] text-center max-w-sm mb-4">
        {description}
      </p>
      {action}
    </div>
  );
}
