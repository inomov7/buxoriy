"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Inbox, LayoutDashboard, Menu, PhoneCall, PhoneForwarded, Target, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { PULSE_EVENT, type PulseDetail } from "@/components/realtime/realtime-pulse";
import { pageAllowed } from "@/lib/permission-rules";

/** Sidebar'ni (mobil menyu) ochish — Sidebar shu hodisani tinglaydi. */
export const OPEN_MENU_EVENT = "crm:open-menu";

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: "direct" | "callbacks" };

const ITEMS: Record<"/owner" | "/call-center", Item[]> = {
  "/call-center": [
    { href: "/call-center/leads", label: "Leadlar", icon: Target },
    { href: "/call-center/inbox", label: "Direct", icon: Inbox, badge: "direct" },
    { href: "/call-center/callbacks", label: "Qayta aloqa", icon: PhoneForwarded, badge: "callbacks" },
    { href: "/call-center/calls", label: "Qo‘ng‘iroq", icon: PhoneCall },
  ],
  "/owner": [
    { href: "/owner", label: "Asosiy", icon: LayoutDashboard },
    { href: "/owner/leads", label: "Leadlar", icon: Target },
    { href: "/owner/inbox", label: "Direct", icon: Inbox, badge: "direct" },
    { href: "/owner/payments", label: "To‘lovlar", icon: Wallet },
  ],
};

/** Telefonda pastki menyu: eng ko‘p ishlatiladigan bo‘limlar + "Menyu" (to‘liq ro‘yxat). Kompyuterda ko‘rinmaydi. */
export function MobileNav({ basePath, permissions }: { basePath: "/owner" | "/call-center"; permissions?: string[] | null }) {
  const pathname = usePathname();
  const [badges, setBadges] = useState({ direct: 0, callbacks: 0 });

  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<PulseDetail>).detail?.data;
      if (d) setBadges({ direct: d.direct.unread, callbacks: d.callbacks.due });
    };
    window.addEventListener(PULSE_EVENT, h);
    return () => window.removeEventListener(PULSE_EVENT, h);
  }, []);

  // Cheklangan rolli xodim — faqat ruxsat berilgan bo‘limlar
  const access = permissions ? { perms: new Set(permissions), roleName: null } : null;
  const items = ITEMS[basePath].filter((i) => !access || pageAllowed(access, i.href));
  const active = (href: string) => (href === basePath ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[hsl(var(--border))] bg-[hsl(var(--card))]/95 backdrop-blur supports-[backdrop-filter]:bg-[hsl(var(--card))]/85"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="grid grid-cols-5 h-16">
        {items.map((i) => {
          const n = i.badge ? badges[i.badge] : 0;
          const on = active(i.href);
          return (
            <Link key={i.href} href={i.href} className={cn("relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold", on ? "text-[hsl(var(--primary))]" : "text-[hsl(var(--muted-foreground))]")}>
              <span className="relative">
                <i.icon className="w-6 h-6" />
                {n > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] leading-[18px] text-center font-bold">{n > 99 ? "99+" : n}</span>
                )}
              </span>
              <span className="truncate max-w-full px-1">{i.label}</span>
            </Link>
          );
        })}
        <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))} className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[hsl(var(--muted-foreground))] cursor-pointer">
          <Menu className="w-6 h-6" />
          <span>Menyu</span>
        </button>
      </div>
    </nav>
  );
}
