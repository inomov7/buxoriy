"use client";

import { usePathname } from "next/navigation";
import { Smartphone } from "lucide-react";
import { APP_NOT_CONNECTED_TEXT, isAppOnlyPage } from "@/lib/app-status";

/** "Mobil ilova hali ulanmagan" — yopiq bo‘lim o‘rniga yoki kartochka ichida ko‘rsatiladi. */
export function AppNotConnected({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <div className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-[hsl(var(--border))] bg-[hsl(var(--muted))]/40 text-sm">
        <Smartphone className="w-4 h-4 shrink-0 text-[hsl(var(--muted-foreground))]" />
        <span className="text-[hsl(var(--muted-foreground))]">
          <b className="text-[hsl(var(--foreground))]">{APP_NOT_CONNECTED_TEXT}.</b> Bu imkoniyat ilova ulangach ishlaydi.
        </span>
      </div>
    );
  }
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="max-w-md text-center p-8 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] space-y-3">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[hsl(var(--primary))]/10 text-[hsl(var(--primary))] flex items-center justify-center">
          <Smartphone className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-[hsl(var(--foreground))]">{APP_NOT_CONNECTED_TEXT}</h1>
        <p className="text-sm text-[hsl(var(--muted-foreground))]">
          Bu bo‘lim o‘quvchilar va ota-onalarning mobil ilovasi bilan ishlaydi. Ilova ulangach, bo‘lim avtomatik ochiladi.
        </p>
      </div>
    </div>
  );
}

/** Panel layout'larida: ilovaga bog‘liq sahifa ochilsa, mazmun o‘rniga xabar chiqadi (menyu joyida qoladi). */
export function AppGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return isAppOnlyPage(pathname) ? <AppNotConnected /> : <>{children}</>;
}
