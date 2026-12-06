"use client";

import { pageAllowed } from "@/lib/permission-rules";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { APP_NOT_CONNECTED_TEXT, isAppOnlyPage } from "@/lib/app-status";
import {
  LayoutDashboard,
  Plug,
  Users,
  GraduationCap,
  BookOpen,
  Layers,
  CreditCard,
  CalendarClock,
  BarChart3,
  MessageSquare,
  Megaphone,
  ShieldAlert,
  UserCheck,
  FileSpreadsheet,
  Award,
  LifeBuoy,
  ScrollText,
  Settings,
  PhoneCall,
  UserPlus,
  PhoneForwarded,
  Clock,
  Calendar,
  ClipboardCheck,
  Star,
  Video,
  MessageCircle,
  FileText,
  Library,
  Bell,
  UserCircle,
  LogOut,
  Moon,
  Sun,
  ChevronLeft,
  Menu,
  X,
  Target,
  MonitorSmartphone,
  Trophy,
  Layers3,
  CalendarX,
  Mail,
  Gift,
  Building2,
  Wallet,
  DatabaseBackup,
  PiggyBank,
  HandCoins,
  MapPinned, UserCog, AlertTriangle, Hourglass, CalendarDays, FileCheck2, Inbox, Bot } from "lucide-react";

interface NavItem {
  title: string;
  href: string;
  icon: React.ReactNode;
  badge?: number;
}

interface SidebarProps {
  role: "CREATOR" | "OWNER" | "CALL_CENTER" | "TEACHER";
  userName: string;
  userRole: string;
  /** Sarlavhada ko‘rinadigan o‘quv markazi nomi */
  centerName?: string;
  /** Markaz logotipi (bo‘lmasa standart belgi) */
  logoUrl?: string | null;
  /** Xodim roli ruxsatlari (null/undefined — to‘liq huquq) va rol nomi */
  permissions?: string[] | null;
  roleName?: string | null;
  /** Telefonda pastki menyu bor — yuqoridagi suzuvchi menyu tugmasi kerak emas */
  hasMobileNav?: boolean;
}

const creatorNavItems: NavItem[] = [
  { title: "Markazlar", href: "/creator", icon: <Building2 className="w-5 h-5" /> },
  { title: "Moliya", href: "/creator/billing", icon: <Wallet className="w-5 h-5" /> },
  { title: "Onlayn to‘lovlar", href: "/creator/payments", icon: <CreditCard className="w-5 h-5" /> },
  { title: "Yordam so‘rovlari", href: "/creator/support", icon: <LifeBuoy className="w-5 h-5" /> },
  { title: "Tizim", href: "/creator/system", icon: <DatabaseBackup className="w-5 h-5" /> },
];

const ownerNavItems: NavItem[] = [
  { title: "Dashboard", href: "/owner", icon: <LayoutDashboard className="w-5 h-5" /> },
  { title: "O'quvchilar", href: "/owner/students", icon: <Users className="w-5 h-5" /> },
  { title: "O'qituvchilar", href: "/owner/teachers", icon: <GraduationCap className="w-5 h-5" /> },
  { title: "Xodimlar va rollar", href: "/owner/staff", icon: <UserCog className="w-5 h-5" /> },
  { title: "Guruhlar", href: "/owner/groups", icon: <Layers className="w-5 h-5" /> },
  { title: "Guruh so‘rovlari", href: "/owner/join-requests", icon: <UserCheck className="w-5 h-5" /> },
  { title: "Dars jadvali", href: "/owner/timetable", icon: <CalendarDays className="w-5 h-5" /> },
  { title: "Imtihonlar", href: "/owner/exams", icon: <FileCheck2 className="w-5 h-5" /> },
  { title: "Kutish ro‘yxati", href: "/owner/waitlist", icon: <Hourglass className="w-5 h-5" /> },
  { title: "Kurslar", href: "/owner/courses", icon: <BookOpen className="w-5 h-5" /> },
  { title: "Reyting", href: "/owner/leaderboard", icon: <Trophy className="w-5 h-5" /> },
  { title: "Kela olmayman", href: "/owner/absences", icon: <CalendarX className="w-5 h-5" /> },
  { title: "So'z kartochkalari", href: "/owner/flashcards", icon: <Layers3 className="w-5 h-5" /> },
  { title: "Shaxsiy xabarlar", href: "/owner/messages", icon: <Mail className="w-5 h-5" /> },
  { title: "Leadlar", href: "/owner/leads", icon: <Target className="w-5 h-5" /> },
  { title: "Direct xabarlar", href: "/owner/inbox", icon: <Inbox className="w-5 h-5" /> },
  { title: "Marketing", href: "/owner/marketing", icon: <Megaphone className="w-5 h-5" /> },
  { title: "Integratsiyalar", href: "/owner/integrations", icon: <Plug className="w-5 h-5" /> },
  { title: "Avtomatlashtirish", href: "/owner/automation", icon: <Bot className="w-5 h-5" /> },
  { title: "Ketish xavfi", href: "/owner/churn", icon: <ShieldAlert className="w-5 h-5" /> },
  { title: "Qo‘ng‘iroqlar", href: "/owner/calls", icon: <PhoneCall className="w-5 h-5" /> },
  { title: "Operatorlar KPI", href: "/owner/operators-kpi", icon: <Award className="w-5 h-5" /> },
  { title: "Takliflar va promo", href: "/owner/promo", icon: <Gift className="w-5 h-5" /> },
  { title: "To'lovlar", href: "/owner/payments", icon: <CreditCard className="w-5 h-5" /> },
  { title: "Qarzdorlar", href: "/owner/debtors", icon: <AlertTriangle className="w-5 h-5" /> },
  { title: "Bo‘lib to‘lash", href: "/owner/installments", icon: <CalendarClock className="w-5 h-5" /> },
  { title: "Kassa", href: "/owner/cashbox", icon: <Wallet className="w-5 h-5" /> },
  { title: "Moliya", href: "/owner/finance", icon: <PiggyBank className="w-5 h-5" /> },
  { title: "Ustozlar oyligi", href: "/owner/salaries", icon: <HandCoins className="w-5 h-5" /> },
  { title: "Filiallar", href: "/owner/branches", icon: <MapPinned className="w-5 h-5" /> },
  { title: "Abonementlar", href: "/owner/subscriptions", icon: <CalendarClock className="w-5 h-5" /> },
  { title: "Statistika", href: "/owner/statistics", icon: <BarChart3 className="w-5 h-5" /> },
  { title: "Hisobotlar", href: "/owner/reports", icon: <FileSpreadsheet className="w-5 h-5" /> },
  { title: "Ustozlar samaradorligi", href: "/owner/teacher-performance", icon: <Award className="w-5 h-5" /> },
  { title: "Chat monitoring", href: "/owner/chat-monitoring", icon: <MessageSquare className="w-5 h-5" /> },
  { title: "E'lonlar va SMS", href: "/owner/announcements", icon: <Megaphone className="w-5 h-5" /> },
  { title: "So‘rovnomalar", href: "/owner/surveys", icon: <ClipboardCheck className="w-5 h-5" /> },
  { title: "Faoliyat tarixi", href: "/owner/audit-logs", icon: <ScrollText className="w-5 h-5" /> },
  { title: "Sessiyalar", href: "/owner/sessions", icon: <MonitorSmartphone className="w-5 h-5" /> },
  { title: "Sozlamalar", href: "/owner/settings", icon: <Settings className="w-5 h-5" /> },
  { title: "Yordam", href: "/owner/support", icon: <LifeBuoy className="w-5 h-5" /> },
];

const callCenterNavItems: NavItem[] = [
  { title: "Dashboard", href: "/call-center", icon: <LayoutDashboard className="w-5 h-5" /> },
  { title: "Leadlar", href: "/call-center/leads", icon: <UserPlus className="w-5 h-5" /> },
  { title: "Direct xabarlar", href: "/call-center/inbox", icon: <Inbox className="w-5 h-5" /> },
  { title: "Guruh so‘rovlari", href: "/call-center/join-requests", icon: <UserCheck className="w-5 h-5" /> },
  { title: "Qayta aloqa", href: "/call-center/callbacks", icon: <PhoneForwarded className="w-5 h-5" /> },
  { title: "Qarzdorlar", href: "/call-center/debtors", icon: <AlertTriangle className="w-5 h-5" /> },
  { title: "Ketish xavfi", href: "/call-center/churn", icon: <ShieldAlert className="w-5 h-5" /> },
  { title: "Kutish ro‘yxati", href: "/call-center/waitlist", icon: <Hourglass className="w-5 h-5" /> },
  { title: "Qo‘ng‘iroqlar", href: "/call-center/calls", icon: <PhoneCall className="w-5 h-5" /> },
  { title: "O'quvchilar", href: "/call-center/students", icon: <Users className="w-5 h-5" /> },
  { title: "Kela olmayman", href: "/call-center/absences", icon: <CalendarX className="w-5 h-5" /> },
  { title: "Takliflar va promo", href: "/call-center/referrals", icon: <Gift className="w-5 h-5" /> },
  { title: "Reyting", href: "/call-center/leaderboard", icon: <Trophy className="w-5 h-5" /> },
  { title: "Sessiyalar", href: "/call-center/sessions", icon: <MonitorSmartphone className="w-5 h-5" /> },
];

const teacherNavItems: NavItem[] = [
  { title: "Dashboard", href: "/teacher", icon: <LayoutDashboard className="w-5 h-5" /> },
  { title: "Guruhlarim", href: "/teacher/groups", icon: <Layers className="w-5 h-5" /> },
  { title: "Qo‘shilish so‘rovlari", href: "/teacher/join-requests", icon: <UserPlus className="w-5 h-5" /> },
  { title: "O'quvchilar", href: "/teacher/students", icon: <Users className="w-5 h-5" /> },
  { title: "Dars jadvali", href: "/teacher/schedule", icon: <Calendar className="w-5 h-5" /> },
  { title: "Davomat", href: "/teacher/attendance", icon: <ClipboardCheck className="w-5 h-5" /> },
  { title: "Baholar", href: "/teacher/grades", icon: <Star className="w-5 h-5" /> },
  { title: "Imtihonlar", href: "/teacher/exams", icon: <FileCheck2 className="w-5 h-5" /> },
  { title: "Video darslar", href: "/teacher/video-lessons", icon: <Video className="w-5 h-5" /> },
  { title: "Chat", href: "/teacher/chat", icon: <MessageCircle className="w-5 h-5" /> },
  { title: "Shaxsiy xabarlar", href: "/teacher/messages", icon: <Mail className="w-5 h-5" /> },
  { title: "Kela olmayman", href: "/teacher/absences", icon: <CalendarX className="w-5 h-5" /> },
  { title: "Reyting", href: "/teacher/leaderboard", icon: <Trophy className="w-5 h-5" /> },
  { title: "So'z kartochkalari", href: "/teacher/flashcards", icon: <Layers3 className="w-5 h-5" /> },
  { title: "Uyga vazifa", href: "/teacher/homework", icon: <FileText className="w-5 h-5" /> },
  { title: "Kutubxona", href: "/teacher/library", icon: <Library className="w-5 h-5" /> },
  { title: "Bildirishnomalar", href: "/teacher/notifications", icon: <Bell className="w-5 h-5" /> },
  { title: "Oyligim", href: "/teacher/salary", icon: <HandCoins className="w-5 h-5" /> },
  { title: "Profil", href: "/teacher/profile", icon: <UserCircle className="w-5 h-5" /> },
  { title: "Qurilmalarim", href: "/teacher/sessions", icon: <MonitorSmartphone className="w-5 h-5" /> },
];

export function Sidebar({ role, userName, userRole, centerName, logoUrl, permissions, roleName, hasMobileNav }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  // Telefondagi pastki menyudan "Menyu" bosilganda
  useEffect(() => {
    const open = () => setIsMobileOpen(true);
    window.addEventListener("crm:open-menu", open);
    return () => window.removeEventListener("crm:open-menu", open);
  }, []);

  // Administrator sessiyani tugatsa — sahifa darhol login'ga o'tadi (keyingi bosishni kutmasdan)
  useEffect(() => {
    const check = async () => {
      try {
        const res = await fetch("/api/v1/sessions/current", { cache: "no-store" });
        if (res.status === 401) window.location.href = "/api/v1/auth/logout?reason=session_ended";
      } catch {
        // tarmoq yo'q — keyingi tekshiruvda
      }
    };
    const id = setInterval(check, 30_000);
    const onFocus = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  const allItems =
    role === "CREATOR"
      ? creatorNavItems
      : role === "OWNER"
      ? ownerNavItems
      : role === "CALL_CENTER"
        ? callCenterNavItems
        : teacherNavItems;
  // Cheklangan rolli xodim faqat ruxsat berilgan bo‘limlarni ko‘radi
  const access = permissions ? { perms: new Set(permissions), roleName: roleName ?? null } : null;
  const navItems = access ? allItems.filter((item) => pageAllowed(access, item.href)) : allItems;

  const roleLabels: Record<string, string> = {
    CREATOR: "Platforma egasi",
    OWNER: "Super admin",
    CALL_CENTER: "Operator",
    TEACHER: "O'qituvchi",
  };

  const isActive = (href: string) => {
    if (href === `/${role.toLowerCase().replace("_", "-")}`) {
      return pathname === href;
    }
    return pathname.startsWith(href);
  };

  const handleLogout = async () => {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className={cn(
        "flex items-center gap-3 px-4 h-16 border-b border-[hsl(var(--sidebar-border))] flex-shrink-0",
        isCollapsed && "justify-center px-2"
      )}>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" className="w-9 h-9 rounded-xl object-cover flex-shrink-0 bg-white" />
        ) : (
          <div className="w-9 h-9 rounded-xl gradient-primary flex items-center justify-center flex-shrink-0">
            <GraduationCap className="w-5 h-5 text-white" />
          </div>
        )}
        {!isCollapsed && (
          <div className="flex-1 min-w-0">
            <h1 className="text-sm font-bold text-[hsl(var(--sidebar-foreground))] truncate" title={centerName}>
              {role === "CREATOR" ? "Alif Edu" : centerName || "Ta'lim Markazi"}
            </h1>
            <p className="text-xs text-[hsl(var(--muted-foreground))] truncate">
              {role === "CREATOR" ? "Platforma boshqaruvi" : "CRM"}
            </p>
          </div>
        )}
        {/* Desktop collapse button */}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="hidden lg:flex w-7 h-7 rounded-lg items-center justify-center hover:bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))] transition-colors"
        >
          <ChevronLeft className={cn("w-4 h-4 transition-transform", isCollapsed && "rotate-180")} />
        </button>
        {/* Mobile close button */}
        <button
          onClick={() => setIsMobileOpen(false)}
          className="lg:hidden w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setIsMobileOpen(false)}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all",
              isCollapsed && "justify-center px-2",
              isActive(item.href)
                ? "bg-[hsl(var(--sidebar-accent))] text-white shadow-md shadow-[hsl(var(--sidebar-accent))/20]"
                : "text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--sidebar-foreground))]"
            )}
            title={isCollapsed ? item.title : undefined}
          >
            {item.icon}
            {!isCollapsed && (
              <>
                <span className="flex-1 truncate">{item.title}</span>
                {isAppOnlyPage(item.href) && (
                  <span
                    title={APP_NOT_CONNECTED_TEXT}
                    className="px-1.5 py-0.5 rounded-md bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] text-[10px] font-semibold"
                  >
                    Ilova
                  </span>
                )}
                {item.badge && item.badge > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </>
            )}
          </Link>
        ))}
      </nav>

      {/* Bottom section */}
      <div className="p-3 border-t border-[hsl(var(--sidebar-border))] space-y-2">
        {/* Theme toggle */}
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className={cn(
            "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium w-full transition-all text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--sidebar-foreground))]",
            isCollapsed && "justify-center px-2"
          )}
        >
          {theme === "dark" ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          {!isCollapsed && <span>{theme === "dark" ? "Yorug' rejim" : "Qorong'u rejim"}</span>}
        </button>

        {/* User info & Logout */}
        <div className={cn(
          "flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[hsl(var(--accent))]",
          isCollapsed && "justify-center px-2"
        )}>
          <div className="w-8 h-8 rounded-lg gradient-primary flex items-center justify-center flex-shrink-0">
            <span className="text-white text-xs font-bold">
              {userName.split(" ").map(n => n[0]).join("").slice(0, 2)}
            </span>
          </div>
          {!isCollapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[hsl(var(--sidebar-foreground))] truncate">{userName}</p>
              <p className="text-xs text-[hsl(var(--muted-foreground))] truncate">{roleName || roleLabels[userRole] || userRole}</p>
            </div>
          )}
          <button
            onClick={handleLogout}
            className={cn(
              "w-7 h-7 rounded-lg flex items-center justify-center hover:bg-red-100 dark:hover:bg-red-950/30 text-[hsl(var(--muted-foreground))] hover:text-red-600 transition-colors",
              isCollapsed && "hidden"
            )}
            title="Chiqish"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Menu Button */}
      <button
        id="mobile-menu-button"
        onClick={() => setIsMobileOpen(true)}
        className={cn(
          "lg:hidden fixed top-4 left-4 z-50 w-10 h-10 rounded-xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] flex items-center justify-center shadow-lg",
          hasMobileNav && "hidden"
        )}
      >
        <Menu className="w-5 h-5 text-[hsl(var(--foreground))]" />
      </button>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 z-40 backdrop-blur-sm"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed top-0 left-0 h-full bg-[hsl(var(--sidebar))] border-r border-[hsl(var(--sidebar-border))] z-50 transition-all duration-300",
          // Desktop
          isCollapsed ? "w-[72px]" : "w-[260px]",
          // Mobile
          "lg:relative",
          isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        {sidebarContent}
      </aside>
    </>
  );
}
