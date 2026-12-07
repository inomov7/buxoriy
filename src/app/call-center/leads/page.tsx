"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { withStages, type LeadStageDto } from "@/lib/lead-stages";
import { usePersistentState } from "@/lib/use-persistent-state";
import { useLeadUrl } from "@/lib/use-lead-url";
import {
  Target,
  Plus,
  Search,
  Filter,
  Phone,
  PhoneCall,
  Calendar,
  Clock,
  User,
  CheckCircle2,
  XCircle,
  Sparkles,
  ArrowRight,
  MessageSquare,
  GripVertical,
  AlertCircle,
  CalendarClock,
  Timer,
  HelpCircle,
  UserCheck,
  ThumbsDown,
  Tag,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  BookOpen,
  Eye,
  X,
  RotateCcw, Layers } from "lucide-react";
import { StatCard } from "@/components/shared/stat-card";
import { useDragAutoScroll } from "@/lib/use-drag-auto-scroll";
import { useToast } from "@/components/shared/toast";
import { generatePasswords } from "@/lib/passwords";
import { MOBILE_APP_CONNECTED } from "@/lib/app-status";
import { LeadInsights, QualityBadge, type LeadQuality } from "@/components/leads/lead-insights";
import { LeadImportButton } from "@/components/leads/lead-import-modal";
import { SalesScriptButton } from "@/components/leads/sales-script-button";
import { usePulse } from "@/components/realtime/realtime-pulse";
import Link from "next/link";

type LeadStatus =
  | "UNREVIEWED"
  | "NEW"
  | "FIRST_CALL"
  | "NO_ANSWER"
  | "CALLBACK"
  | "IN_PROGRESS"
  | "THINKING"
  | "TRIAL_LESSON"
  | "TRIAL_ATTENDED"
  | "PAYMENT_PENDING"
  | "PARTIAL_PAYMENT"
  | "PAID"
  | "REGISTERED"
  | "REJECTED";

// Standart parollar to'plami (Call center o'quvchiga berishi uchun)

interface Lead {
  id: string;
  fullName: string;
  phone: string;
  course: string;
  source: string;
  status: LeadStatus;
  stageId?: string | null;
  operatorId?: string | null;
  operator: string;
  isMine?: boolean;
  isClaimed?: boolean;
  callCount: number;
  lastCallNote?: string;
  rejectionReason?: string;
  callbackReason?: string;
  nextContactDate?: string;
  createdAt: string;  quality?: LeadQuality;
  campaign?: string | null;

}

// Qo'shimcha qayta aloqa sabablari
export const CALLBACK_REASONS = [
  "Ota-onasi bilan maslahatlashadi",
  "Ishda / Band edi, keyinroq gaplashamiz",
  "Oylik olgandan so'ng to'laydi",
  "Dars jadvalini aniqlashtirmoqchi",
  "Sinov darsiga vaqt belgilamoqchi",
  "O'ylab ko'rib o'zi yozadi",
  "Boshqa sabab",
];

// Qo'shimcha rad etish sabablari
export const REJECTION_REASONS = [
  "Narxi qimmatlik qildi",
  "Manzil uzoq / Noqulay lokatsiya",
  "Vaqt / Dars jadvali to'g'ri kelmadi",
  "Boshqa o'quv markazini tanladi",
  "Telefon ko'tarmadi / Noto'g'ri raqam",
  "Fikridan qaytdi / O'qish niyati yo'q",
  "Moliyaviy qiyinchilik",
  "Boshqa sabab",
];

// Lead qiziqish sababi / maqsadi
export const LEAD_PURPOSES = [
  "IELTS 7+ sertifikat olish",
  "Noldan boshlab o'rganish",
  "Universitetga kirish imtihonlari",
  "Ish / Karyera rivojlantirish",
  "Farzandini o'qitish uchun",
  "Umumiy gapirish va amaliyot",
];

export function getSourceBadgeStyle(source: string) {
  const s = source?.toUpperCase() || "";
  if (s.includes("FACEBOOK")) return "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25";
  if (s.includes("INSTAGRAM")) return "bg-pink-500/10 text-pink-700 dark:text-pink-300 border-pink-500/25";
  if (s.includes("TIKTOK")) return "bg-zinc-500/10 text-zinc-800 dark:text-zinc-200 border-zinc-500/25";
  if (s.includes("TELEGRAM")) return "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25";
  if (s.includes("PHONE") || s.includes("QO'NG'IROQ")) return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25";
  if (s.includes("WEBSITE")) return "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25";
  if (s.includes("ADVERTISEMENT") || s.includes("REKLAMA")) return "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25";
  if (s.includes("REFERRAL") || s.includes("TAVSIYA")) return "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/25";
  return "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] border-[hsl(var(--border))]";
}

const baseColumns: {
  status: LeadStatus;
  title: string;
  color: string;
  borderColor: string;
  badgeBg: string;
  icon: any;
}[] = [
  {
    status: "NEW",
    title: "Yangi",
    color: "from-blue-500/10 to-blue-500/5",
    borderColor: "border-t-blue-500",
    badgeBg:
      "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
    icon: Sparkles,
  },
  {
    status: "FIRST_CALL",
    title: "Birinchi qo'ng'iroq",
    color: "from-purple-500/10 to-purple-500/5",
    borderColor: "border-t-purple-500",
    badgeBg:
      "bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400",
    icon: PhoneCall,
  },
  {
    status: "CALLBACK",
    title: "Qayta aloqa",
    color: "from-amber-500/10 to-amber-500/5",
    borderColor: "border-t-amber-500",
    badgeBg:
      "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
    icon: Phone,
  },
  {
    status: "THINKING",
    title: "O'ylamoqda",
    color: "from-cyan-500/10 to-cyan-500/5",
    borderColor: "border-t-cyan-500",
    badgeBg:
      "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-400",
    icon: HelpCircle,
  },
  {
    status: "TRIAL_LESSON",
    title: "Sinov darsi",
    color: "from-indigo-500/10 to-indigo-500/5",
    borderColor: "border-t-indigo-500",
    badgeBg:
      "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400",
    icon: Calendar,
  },
  {
    status: "TRIAL_ATTENDED",
    title: "Darsga keldi",
    color: "from-teal-500/10 to-teal-500/5",
    borderColor: "border-t-teal-500",
    badgeBg:
      "bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400",
    icon: UserCheck,
  },
  {
    status: "PAYMENT_PENDING",
    title: "To'lov kutilmoqda",
    color: "from-orange-500/10 to-orange-500/5",
    borderColor: "border-t-orange-500",
    badgeBg:
      "bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400",
    icon: Clock,
  },
  {
    status: "PAID",
    title: "To'lov qildi ✅",
    color: "from-emerald-500/10 to-emerald-500/5",
    borderColor: "border-t-emerald-500",
    badgeBg:
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  {
    status: "REJECTED",
    title: "Rad etildi ❌",
    color: "from-rose-500/10 to-rose-500/5",
    borderColor: "border-t-rose-500",
    badgeBg:
      "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400",
    icon: XCircle,
  },
];

export interface DayOption {
  dateStr: string;
  dayNumber: number;
  shortDay: string;
  monthName: string;
  relativeLabel: string;
  formattedText: string;
}

// Helper to get next 7 days (Bir haftalik sanalar)
function getNext7Days(): DayOption[] {
  const list: DayOption[] = [];
  const dayNames = ["Yak", "Du", "Se", "Chor", "Pay", "Jum", "Shan"];
  const monthNames = [
    "Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun",
    "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"
  ];
  const now = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(now.getDate() + i);
    const pad = (n: number) => n.toString().padStart(2, "0");
    const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    let relativeLabel = "";
    if (i === 0) relativeLabel = "Bugun";
    else if (i === 1) relativeLabel = "Ertaga";
    else if (i === 2) relativeLabel = "Indinga";
    else relativeLabel = dayNames[d.getDay()];

    list.push({
      dateStr,
      dayNumber: d.getDate(),
      shortDay: dayNames[d.getDay()],
      monthName: monthNames[d.getMonth()],
      relativeLabel,
      formattedText: `${d.getDate()}-${monthNames[d.getMonth()]} (${relativeLabel})`,
    });
  }
  return list;
}

// 24-hour hours list (00..23)
const HOURS_24 = Array.from({ length: 24 }, (_, i) => i.toString().padStart(2, "0"));
// Minutes list
const MINUTES = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];
// Popular 24-hour time presets
const POPULAR_24H_TIMES = [
  "09:00", "10:00", "11:00", "12:00",
  "14:00", "15:00", "16:00", "17:00",
  "18:00", "19:00", "20:00", "21:00"
];

// Helper to calculate countdown and badge information for callback leads
function getCallbackRemainingInfo(dateStr?: string) {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  const diffMins = Math.round(diffMs / 60000);

  const formattedDate = target.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
  });
  const formattedTime = target.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (diffMins < 0) {
    const absMins = Math.abs(diffMins);
    const text =
      absMins < 60
        ? `${absMins} daqiqa o'tdi`
        : `${Math.floor(absMins / 60)} soat o'tdi`;
    return {
      isOverdue: true,
      diffMins,
      badgeText: `Vaqti o'tdi! (${text})`,
      badgeStyle:
        "bg-red-500 text-white shadow-sm shadow-red-500/30 font-bold",
      cardBorder: "border-red-500/70 bg-red-500/5",
      formatted: `${formattedDate}, ${formattedTime}`,
    };
  } else if (diffMins <= 15) {
    return {
      isUrgent: true,
      diffMins,
      badgeText:
        diffMins === 0
          ? "Ayni vaqti keldi!"
          : `Shoshiling: ${diffMins} daqiqa qoldi!`,
      badgeStyle:
        "bg-orange-500 text-white shadow-sm shadow-orange-500/30 animate-pulse font-bold",
      cardBorder: "border-orange-500/70 bg-orange-500/5",
      formatted: `${formattedDate}, ${formattedTime}`,
    };
  } else if (diffMins < 60) {
    return {
      isSoon: true,
      diffMins,
      badgeText: `${diffMins} daqiqa qoldi`,
      badgeStyle:
        "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-semibold border border-amber-300 dark:border-amber-800",
      cardBorder: "border-amber-400/50",
      formatted: `${formattedDate}, ${formattedTime}`,
    };
  } else if (diffMins < 1440) {
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return {
      isToday: true,
      diffMins,
      badgeText: `${hours} soat ${mins > 0 ? mins + " daq " : ""}qoldi`,
      badgeStyle:
        "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 font-medium border border-blue-200 dark:border-blue-800",
      cardBorder: "border-blue-300/40",
      formatted: `Bugun, ${formattedTime}`,
    };
  } else {
    const days = Math.floor(diffMins / 1440);
    return {
      isFuture: true,
      diffMins,
      badgeText:
        days === 1
          ? `Ertaga ${formattedTime}`
          : `${days} kundan keyin (${formattedDate})`,
      badgeStyle:
        "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] font-medium border border-[hsl(var(--border))]",
      cardBorder: "",
      formatted: `${formattedDate}, ${formattedTime}`,
    };
  }
}

export default function CallCenterLeadsPage() {
  const toast = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = usePersistentState("cc-leads:searchQuery", "");
  const [selectedSource, setSelectedSource] = usePersistentState<string>("cc-leads:selectedSource", "ALL");
  const [selectedQuality, setSelectedQuality] = usePersistentState<string>("cc-leads:selectedQuality", "ALL");
  const [selectedCourse, setSelectedCourse] = usePersistentState<string>("cc-leads:selectedCourse", "ALL");
  const [viewMode, setViewMode] = usePersistentState<"kanban" | "table">("cc-leads:viewMode", "kanban");
  // Telefonda kanbanning qaysi ustuni ko‘rinadi
  const [mobileColumn, setMobileColumn] = usePersistentState<string | null>("cc-leads:mobileColumn", null);
  const [filterTab, setFilterTab] = usePersistentState<"unassigned" | "mine" | "all">("cc-leads:filterTab", "unassigned");
  const [isNewLeadOpen, setIsNewLeadOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [callNote, setCallNote] = useState("");
  const [newLeadName, setNewLeadName] = useState("");
  const [newLeadPhone, setNewLeadPhone] = useState("");
  const [newLeadCourse, setNewLeadCourse] = useState("Ingliz tili - IELTS");
  const [newLeadSource, setNewLeadSource] = useState("Instagram");
  const [newLeadPurpose, setNewLeadPurpose] = useState(LEAD_PURPOSES[0]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Dedicated Callback Modal State with 1-Week and 24-Hour selectors
  const [callbackModalLead, setCallbackModalLead] = useState<Lead | null>(null);
  const [selectedCallbackDate, setSelectedCallbackDate] = useState("");
  const [selectedCallbackHour, setSelectedCallbackHour] = useState("10");
  const [selectedCallbackMinute, setSelectedCallbackMinute] = useState("00");
  const [selectedCallbackReason, setSelectedCallbackReason] = useState(CALLBACK_REASONS[0]);
  const [callbackNote, setCallbackNote] = useState("");

  // Rejection Reason Modal State
  const [rejectionModalLead, setRejectionModalLead] = useState<Lead | null>(null);
  const [selectedRejectionReason, setSelectedRejectionReason] = useState(REJECTION_REASONS[0]);
  const [rejectionCustomNote, setRejectionCustomNote] = useState("");

  const weekDays = useMemo(() => getNext7Days(), []);

  // Live timer tick so countdowns and sorting update in real time
  const [, setTicker] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setTicker((t) => t + 1);
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  // Drag-and-drop state
  const [draggedLead, setDraggedLead] = useState<Lead | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  // Detailed Lead Modal State
  const [selectedDetailLead, setSelectedDetailLead] = useState<Lead | null>(null);
  // Karta ochiq bo‘lsa manzilda ?lead= — telefonda "orqaga" va Esc kartani yopadi
  useLeadUrl(selectedDetailLead?.id ?? null, () => setSelectedDetailLead(null));
  const [detailNoteInput, setDetailNoteInput] = useState("");
  const [copiedPhone, setCopiedPhone] = useState(false);
  const isDraggingRef = useRef(false);

  // Convert lead to student state (login/parol berish va SMS)
  const [chosenPassword, setChosenPassword] = useState<string>("");
  const [STANDARD_PASSWORDS, setPasswordSuggestions] = useState<string[]>([]);
  const [isConverting, setIsConverting] = useState(false);
  const [convertResult, setConvertResult] = useState<{
    login: string;
    password: string;
    smsStatus: string;
    smsMessage: string;
    groupRequest: string | null;
  } | null>(null);
  // Guruh tanlansa — ustozga tasdiqlash so‘rovi ketadi (tasdiqlagach o‘quvchi guruhga qo‘shiladi)
  const [groupOptions, setGroupOptions] = useState<{ id: string; name: string; course: string; teacher: string; free: number }[]>([]);
  const [chosenGroup, setChosenGroup] = useState("");
  const [groupNote, setGroupNote] = useState("");
  useEffect(() => {
    fetch("/api/v1/staff/join-requests?groups=1")
      .then((r) => (r.ok ? r.json() : { groups: [] }))
      .then((d) => setGroupOptions(d.groups ?? []))
      .catch(() => setGroupOptions([]));
  }, []);
  const [copiedLogin, setCopiedLogin] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);

  useEffect(() => {
    if (selectedDetailLead) {
      setDetailNoteInput(selectedDetailLead.lastCallNote || "");
      setConvertResult(null);
      {
        const fresh = generatePasswords(4);
        setPasswordSuggestions(fresh);
        setChosenPassword(fresh[0]);
      }
      setCopiedLogin(false);
      setCopiedPass(false);
    }
  }, [selectedDetailLead]);

  // Enable continuous auto-scrolling of <main> when dragging near viewport edges or rotating mouse wheel
  useDragAutoScroll(!!draggedLead);

  const fetchLeads = useCallback((isInitial = false) => {
    if (isInitial) setLoading(true);
    fetch("/api/v1/call-center/leads")
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setLeads(data);
        }
      })
      .catch((err) => console.error("Fetch leads error:", err))
      .finally(() => {
        if (isInitial) setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchLeads(true);
    // 4 soniyalik tezkor real-time sinxronizatsiya
  }, [fetchLeads]);
  // Real vaqt: yangi/o‘zgargan lid bo‘lsa darhol (puls), zaxira — har daqiqada
  usePulse((d) => {
    if (d.leadsChanged) fetchLeads(false);
  });

  // Kiruvchi qo‘ng‘iroq oynasidan "Lead kartasi": ?lead=<id> yoki "crm:open-lead" hodisasi
  const [pendingLeadId, setPendingLeadId] = useState<string | null>(null);
  const openedLeadRef = useRef<string | null>(null);
  useEffect(() => {
    setPendingLeadId(new URLSearchParams(window.location.search).get("lead"));
    const onOpen = (e: Event) => setPendingLeadId((e as CustomEvent<string>).detail);
    window.addEventListener("crm:open-lead", onOpen);
    return () => window.removeEventListener("crm:open-lead", onOpen);
  }, []);
  useEffect(() => {
    if (!pendingLeadId || openedLeadRef.current === pendingLeadId) return;
    const lead = leads.find((l) => l.id === pendingLeadId);
    if (lead) {
      openedLeadRef.current = pendingLeadId;
      setSelectedDetailLead(lead);
    }
  }, [pendingLeadId, leads]);

  // Operator o'ziga leadni biriktirish (Claim)
  const handleClaimLead = async (leadId: string) => {
    try {
      const res = await fetch(`/api/v1/call-center/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claim: true }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("Lead sizga muvaffaqiyatli biriktirildi! 🎯");
        fetchLeads(false);
      } else {
        toast.error(data.error || "Leadni biriktirishda xatolik yuz berdi");
        fetchLeads(false);
      }
    } catch (err: any) {
      toast.error("Xatolik yuz berdi: " + err.message);
    }
  };

  // Leadni umumiy navbatga qaytarish (Unclaim)
  const handleUnclaimLead = async (leadId: string) => {
    try {
      const res = await fetch(`/api/v1/call-center/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unclaim: true }),
      });
      if (res.ok) {
        toast.info("Lead umumiy navbatga qaytarildi");
        fetchLeads(false);
      }
    } catch (err: any) {
      toast.error("Xatolik: " + err.message);
    }
  };

  const uniqueCourses = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => {
      if (l.course && l.course !== "Tanlanmagan" && l.course !== "Biriktirilmagan") {
        set.add(l.course);
      }
    });
    return Array.from(set).sort();
  }, [leads]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedSource !== "ALL" ||
    selectedCourse !== "ALL";

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedSource("ALL");
    setSelectedCourse("ALL");
  };

  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      // Navbat / Operator filtri
      if (filterTab === "unassigned" && l.isClaimed) return false;
      if (filterTab === "mine" && !l.isMine) return false;

      // Qidiruv
      const query = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !query ||
        l.fullName.toLowerCase().includes(query) ||
        l.phone.includes(query) ||
        l.course.toLowerCase().includes(query) ||
        (l.operator && l.operator.toLowerCase().includes(query));

      if (!matchesSearch) return false;

      // Source filter
      if (selectedSource !== "ALL") {
        const srcUpper = (l.source || "").toUpperCase();
        if (selectedSource === "INSTAGRAM" && !srcUpper.includes("INSTAGRAM")) return false;
        if (selectedSource === "FACEBOOK" && !srcUpper.includes("FACEBOOK")) return false;
        if (selectedSource === "TIKTOK" && !srcUpper.includes("TIKTOK")) return false;
        if (selectedSource === "TELEGRAM" && !srcUpper.includes("TELEGRAM")) return false;
        if (selectedSource === "WEBSITE" && !srcUpper.includes("WEBSITE")) return false;
        if (selectedSource === "PHONE" && !srcUpper.includes("PHONE") && !srcUpper.includes("QO'NG'IROQ")) return false;
        if (selectedSource === "ADVERTISEMENT" && !srcUpper.includes("ADVERTISEMENT") && !srcUpper.includes("REKLAMA")) return false;
        if (selectedSource === "REFERRAL" && !srcUpper.includes("REFERRAL") && !srcUpper.includes("TAVSIYA")) return false;
        if (selectedSource === "OTHER" && srcUpper !== "OTHER") return false;
      }

      // Sifat filtri
      if (selectedQuality !== "ALL" && (l.quality ?? "UNRATED") !== selectedQuality) return false;

      // Course filter
      if (selectedCourse !== "ALL") {
        if (l.course !== selectedCourse) return false;
      }

      return true;
    });
  }, [leads, filterTab, searchQuery, selectedSource, selectedQuality, selectedCourse]);

  // Map unmapped statuses to nearest kanban column
  const getColumnStatus = (status: LeadStatus): LeadStatus => {
    const mapped: Record<LeadStatus, LeadStatus> = {
      UNREVIEWED: "NEW",
      NEW: "NEW",
      FIRST_CALL: "FIRST_CALL",
      NO_ANSWER: "CALLBACK",
      CALLBACK: "CALLBACK",
      IN_PROGRESS: "FIRST_CALL",
      THINKING: "THINKING",
      TRIAL_LESSON: "TRIAL_LESSON",
      TRIAL_ATTENDED: "TRIAL_ATTENDED",
      PAYMENT_PENDING: "PAYMENT_PENDING",
      PARTIAL_PAYMENT: "PAYMENT_PENDING",
      PAID: "PAID",
      REGISTERED: "PAID",
      REJECTED: "REJECTED",
    };
    return mapped[status] || "NEW";
  };

  // Admin qo‘shgan bosqichlar — asosiy ustunlar orasida o‘z ustuni bo‘ladi
  const [stages, setStages] = useState<LeadStageDto[]>([]);
  const loadStages = useCallback(() => {
    fetch("/api/v1/call-center/lead-stages", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.stages && setStages(d.stages))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    loadStages();
  }, [loadStages]);
  const columns = useMemo(() => withStages(baseColumns, stages, Layers), [stages]);
  /** Lid qaysi ustunda: maxsus bosqich (holati unga mos bo‘lsa) yoki asosiy ustun. */
  const columnKey = (l: { status: LeadStatus; stageId?: string | null }): string => {
    if (l.stageId) {
      const st = stages.find((x) => x.id === l.stageId);
      if (st && getColumnStatus(l.status) === st.afterStatus) return `stage:${st.id}`;
    }
    return getColumnStatus(l.status);
  };
  const activeMobileKey = columns.some((c) => c.key === mobileColumn) ? (mobileColumn as string) : columns[0].key;

  const handleConvertToStudent = async () => {
    if (!selectedDetailLead) return;
    setIsConverting(true);
    try {
      const res = await fetch(`/api/v1/call-center/leads/${selectedDetailLead.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Parol faqat mobil ilova uchun — ilova ulanmaguncha server o‘zi tasodifiy parol yaratadi
        body: JSON.stringify({ password: MOBILE_APP_CONNECTED ? chosenPassword : undefined, groupId: chosenGroup || undefined, note: groupNote || undefined }),
      });

      const data = await res.json();
      if (res.ok) {
        setConvertResult({
          login: data.login,
          password: data.password,
          smsStatus: data.smsStatus || "failed",
          smsMessage: data.smsMessage || "",
          groupRequest: data.groupRequest ?? null,
        });
        setChosenGroup("");
        setGroupNote("");
        setLeads((prev) =>
          prev.map((l) =>
            l.id === selectedDetailLead.id ? { ...l, status: "REGISTERED" as LeadStatus } : l
          )
        );
        setSelectedDetailLead((prev) =>
          prev ? { ...prev, status: "REGISTERED" as LeadStatus } : null
        );
        toast.success("Lead muvaffaqiyatli o'quvchiga aylantirildi");
      } else {
        toast.error(data.error || "O'quvchiga aylantirishda xatolik");
      }
    } catch (err: any) {
      console.error(err);
      toast.error("Xatolik yuz berdi: " + err.message);
    } finally {
      setIsConverting(false);
    }
  };

  // Open callback modal with 1-week and 24-hour initial selections
  const openCallbackModal = useCallback((lead: Lead) => {
    const nowMs = Date.now();
    let target = new Date(nowMs + 30 * 60 * 1000);
    if (lead.nextContactDate) {
      target = new Date(lead.nextContactDate);
    }
    const pad = (n: number) => n.toString().padStart(2, "0");
    const dateStr = `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`;
    const hourStr = pad(target.getHours());
    const m = Math.round(target.getMinutes() / 5) * 5;
    const minStr = pad(m >= 60 ? 55 : m);

    setCallbackModalLead(lead);
    setSelectedCallbackDate(dateStr);
    setSelectedCallbackHour(hourStr);
    setSelectedCallbackMinute(minStr);
    setSelectedCallbackReason(lead.callbackReason || CALLBACK_REASONS[0]);
    setCallbackNote(lead.lastCallNote || "");
  }, []);

  // Open rejection modal with preset reasons
  const openRejectionModal = useCallback((lead: Lead) => {
    setRejectionModalLead(lead);
    setSelectedRejectionReason(lead.rejectionReason || REJECTION_REASONS[0]);
    setRejectionCustomNote("");
  }, []);

  const applyQuickPreset = useCallback((minutesToAdd: number) => {
    const nowMs = Date.now();
    const target = new Date(nowMs + minutesToAdd * 60 * 1000);
    const pad = (n: number) => n.toString().padStart(2, "0");
    const dateStr = `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`;
    const hourStr = pad(target.getHours());
    const m = Math.round(target.getMinutes() / 5) * 5;
    const minStr = pad(m >= 60 ? 55 : m);

    setSelectedCallbackDate(dateStr);
    setSelectedCallbackHour(hourStr);
    setSelectedCallbackMinute(minStr);
  }, []);

  const handleSaveCallback = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!callbackModalLead || !selectedCallbackDate || !selectedCallbackHour) return;

    setIsSubmitting(true);
    const [year, month, day] = selectedCallbackDate.split("-").map(Number);
    const hour = Number(selectedCallbackHour);
    const minute = Number(selectedCallbackMinute || 0);
    const targetDate = new Date(year, month - 1, day, hour, minute, 0);
    const isoString = targetDate.toISOString();

    const finalNote = callbackNote
      ? `${selectedCallbackReason} — ${callbackNote}`
      : selectedCallbackReason;

    const prevLeads = [...leads];
    setLeads(
      leads.map((l) =>
        l.id === callbackModalLead.id
          ? {
              ...l,
              status: "CALLBACK" as LeadStatus,
              nextContactDate: isoString,
              callbackReason: selectedCallbackReason,
              lastCallNote: finalNote,
            }
          : l
      )
    );

    try {
      const res = await fetch(
        `/api/v1/call-center/leads/${callbackModalLead.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "CALLBACK",
            nextContactDate: isoString,
            callbackReason: selectedCallbackReason,
            note: finalNote,
          }),
        }
      );

      if (!res.ok) {
        setLeads(prevLeads);
      }
    } catch (err) {
      console.error(err);
      setLeads(prevLeads);
    } finally {
      setIsSubmitting(false);
      setCallbackModalLead(null);
    }
  };

  const handleSaveRejection = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!rejectionModalLead) return;

    setIsSubmitting(true);
    const finalReason = selectedRejectionReason;
    const finalNote = rejectionCustomNote
      ? `${finalReason}: ${rejectionCustomNote}`
      : finalReason;

    const prevLeads = [...leads];
    setLeads(
      leads.map((l) =>
        l.id === rejectionModalLead.id
          ? {
              ...l,
              status: "REJECTED" as LeadStatus,
              rejectionReason: finalReason,
              lastCallNote: finalNote,
            }
          : l
      )
    );

    try {
      const res = await fetch(
        `/api/v1/call-center/leads/${rejectionModalLead.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "REJECTED",
            rejectionReason: finalReason,
            note: finalNote,
          }),
        }
      );

      if (res.ok) {
        setRejectionModalLead(null);
        fetchLeads();
      } else {
        setLeads(prevLeads);
      }
    } catch (err) {
      console.error("Rejection save error:", err);
      setLeads(prevLeads);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Drag handlers
  const handleDragStart = (e: React.DragEvent, lead: Lead) => {
    isDraggingRef.current = true;
    setDraggedLead(lead);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", lead.id);
    const target = e.currentTarget as HTMLElement;
    setTimeout(() => {
      target.style.opacity = "0.4";
    }, 0);
  };

  const handleDragEnd = (e: React.DragEvent) => {
    const target = e.currentTarget as HTMLElement;
    target.style.opacity = "1";
    setDraggedLead(null);
    setDragOverColumn(null);
    setTimeout(() => {
      isDraggingRef.current = false;
    }, 120);
  };

  const handleDragOver = (e: React.DragEvent, columnStatus: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverColumn(columnStatus);
  };

  const handleDrop = async (e: React.DragEvent, target: { status: LeadStatus; stageId: string | null }) => {
    const targetStatus = target.status;
    const targetStage = target.stageId;
    e.preventDefault();
    setDragOverColumn(null);

    if (!draggedLead) return;

    // If dragged into CALLBACK, open the callback scheduling modal
    if (targetStatus === "CALLBACK" && !targetStage) {
      openCallbackModal(draggedLead);
      setDraggedLead(null);
      return;
    }

    // If dragged into REJECTED, open the rejection reason modal
    if (targetStatus === "REJECTED" && !targetStage) {
      openRejectionModal(draggedLead);
      setDraggedLead(null);
      return;
    }

    if (draggedLead.status === targetStatus && (draggedLead.stageId ?? null) === targetStage) {
      setDraggedLead(null);
      return;
    }

    // Optimistic update
    const previousLeads = [...leads];
    setLeads(
      leads.map((l) =>
        l.id === draggedLead.id ? { ...l, status: targetStatus, stageId: targetStage } : l
      )
    );

    try {
      const res = await fetch(
        `/api/v1/call-center/leads/${draggedLead.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: targetStatus, stageId: targetStage }),
        }
      );

      if (!res.ok) {
        setLeads(previousLeads);
      }
    } catch (err) {
      console.error("Error updating lead status:", err);
      setLeads(previousLeads);
    }

    setDraggedLead(null);
  };

  const handleStatusChange = async (leadId: string, nextStatus: LeadStatus, nextStage: string | null = null) => {
    if (nextStatus === "CALLBACK" && !nextStage) {
      const target = leads.find((l) => l.id === leadId);
      if (target) {
        openCallbackModal(target);
        return;
      }
    }

    if (nextStatus === "REJECTED" && !nextStage) {
      const target = leads.find((l) => l.id === leadId);
      if (target) {
        openRejectionModal(target);
        return;
      }
    }

    const previousLeads = [...leads];
    setLeads(
      leads.map((l) => (l.id === leadId ? { ...l, status: nextStatus, stageId: nextStage } : l))
    );

    try {
      const res = await fetch(`/api/v1/call-center/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, stageId: nextStage }),
      });

      if (!res.ok) {
        setLeads(previousLeads);
      }
    } catch (err) {
      console.error(err);
      setLeads(previousLeads);
    }
  };

  const handleAddLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLeadName || !newLeadPhone) return;

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/v1/call-center/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: newLeadName,
          phone: newLeadPhone,
          source: newLeadSource.toUpperCase(),
          note: `Maqsad: ${newLeadPurpose} | Manba: ${newLeadSource}`,
        }),
      });

      if (res.ok) {
        fetchLeads();
        setNewLeadName("");
        setNewLeadPhone("");
        setIsNewLeadOpen(false);
        toast.success("Lead muvaffaqiyatli saqlandi");
      } else {
        const data = await res.json();
        toast.error(data.error || "Lead saqlashda xatolik");
      }
    } catch (err) {
      console.error(err);
      toast.error("Xatolik yuz berdi");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveCallNote = async () => {
    if (!selectedLead) return;
    setIsSubmitting(true);

    try {
      const res = await fetch(
        `/api/v1/call-center/leads/${selectedLead.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "IN_PROGRESS",
            note: callNote || "Qo'ng'iroq qilindi",
          }),
        }
      );

      if (res.ok) {
        setLeads(
          leads.map((l) =>
            l.id === selectedLead.id
              ? {
                  ...l,
                  status: "IN_PROGRESS" as LeadStatus,
                  callCount: l.callCount + 1,
                  lastCallNote: callNote || "Qo'ng'iroq qilindi",
                }
              : l
          )
        );
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSelectedLead(null);
      setCallNote("");
      setIsSubmitting(false);
    }
  };

  // Stats
  const totalLeads = leads.length;
  const newLeads = leads.filter(
    (l) => l.status === "NEW" || l.status === "UNREVIEWED"
  ).length;
  const callbackLeads = leads.filter(
    (l) => getColumnStatus(l.status) === "CALLBACK"
  ).length;
  const trialLeads = leads.filter((l) => l.status === "TRIAL_LESSON").length;

  const currentSelectedDayInfo = weekDays.find(
    (d) => d.dateStr === selectedCallbackDate
  );

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Leadlar Pipeline
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Leadlarni bosqichma-bosqich kuzating — Qayta aloqa vaqtiga oz vaqt qolganlari eng yuqorida turadi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* View toggle */}
          <div className="flex items-center rounded-xl border border-[hsl(var(--border))] p-1 bg-[hsl(var(--card))]">
            <button
              onClick={() => setViewMode("kanban")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                viewMode === "kanban"
                  ? "bg-[hsl(var(--primary))] text-white shadow-sm"
                  : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              }`}
            >
              Kanban
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                viewMode === "table"
                  ? "bg-[hsl(var(--primary))] text-white shadow-sm"
                  : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
              }`}
            >
              Jadval
            </button>
          </div>

          <SalesScriptButton />
          <LeadImportButton apiBase="/api/v1/call-center" onImported={() => fetchLeads()} />
          <button
            onClick={() => setIsNewLeadOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Lead qo&apos;shish
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          title="Jami Leadlar"
          value={totalLeads.toString()}
          icon={Target}
          iconColor="text-blue-500"
          iconBg="bg-blue-50 dark:bg-blue-950/40"
        />
        <StatCard
          title="Yangi leadlar"
          value={newLeads.toString()}
          icon={Sparkles}
          iconColor="text-purple-500"
          iconBg="bg-purple-50 dark:bg-purple-950/40"
        />
        <StatCard
          title="Qayta aloqa kutilayotgan"
          value={callbackLeads.toString()}
          icon={CalendarClock}
          iconColor="text-amber-500"
          iconBg="bg-amber-50 dark:bg-amber-950/40"
        />
        <StatCard
          title="Sinov darsidagi"
          value={trialLeads.toString()}
          icon={Calendar}
          iconColor="text-emerald-500"
          iconBg="bg-emerald-50 dark:bg-emerald-950/40"
        />
      </div>

      {/* Queue / Operator Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] shadow-sm">
        <button
          onClick={() => setFilterTab("unassigned")}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            filterTab === "unassigned"
              ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/25 scale-[1.02]"
              : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]/50"
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>📥 Umumiy yangi navbat (Barcha operatorlarga)</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
              filterTab === "unassigned"
                ? "bg-white/20 text-white"
                : "bg-blue-500/10 text-blue-600 dark:text-blue-400"
            }`}
          >
            {leads.filter((l) => !l.isClaimed).length}
          </span>
        </button>

        <button
          onClick={() => setFilterTab("mine")}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            filterTab === "mine"
              ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md shadow-emerald-500/25 scale-[1.02]"
              : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]/50"
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>👤 Mening lidlarim (Shaxsiy)</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
              filterTab === "mine"
                ? "bg-white/20 text-white"
                : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {leads.filter((l) => l.isMine).length}
          </span>
        </button>

        <button
          onClick={() => setFilterTab("all")}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            filterTab === "all"
              ? "bg-[hsl(var(--primary))] text-white shadow-md scale-[1.02]"
              : "text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]/50"
          }`}
        >
          <Filter className="w-4 h-4" />
          <span>🌐 Barcha lidlar (Umumiy ro&apos;yxat)</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
              filterTab === "all"
                ? "bg-white/20 text-white"
                : "bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
            }`}
          >
            {leads.length}
          </span>
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="space-y-2 p-3 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))]">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative flex-1 min-w-0 lg:min-w-[240px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
            <input
              type="text"
              placeholder="Ism, telefon yoki kurs nomi bo'yicha qidirish..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-10 pr-9 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                title="Tozalash"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Filters row */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap lg:justify-end items-center gap-2">
            {/* Source Filter */}
            <div className="relative flex-1 sm:flex-initial">
              <select
                value={selectedSource}
                onChange={(e) => setSelectedSource(e.target.value)}
                className="w-full sm:w-auto h-10 pl-3 pr-8 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs font-medium text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))] cursor-pointer"
              >
                <option value="ALL">Manba: Barchasi</option>
                <option value="INSTAGRAM">📸 Instagram</option>
                <option value="FACEBOOK">📘 Facebook</option>
                <option value="TIKTOK">🎵 TikTok</option>
                <option value="TELEGRAM">✈️ Telegram</option>
                <option value="WEBSITE">🌐 Veb-sayt</option>
                <option value="PHONE">📞 Qo&apos;ng&apos;iroq</option>
                <option value="ADVERTISEMENT">📢 Reklama</option>
                <option value="REFERRAL">👥 Tavsiya</option>
                <option value="OTHER">📁 Boshqa</option>
              </select>
            </div>

            <Link
              href="/call-center/leads/duplicates"
              className="h-10 px-3 inline-flex items-center rounded-xl border border-[hsl(var(--border))] text-xs font-medium hover:bg-[hsl(var(--muted))] whitespace-nowrap"
              title="Bir xil raqamli lidlarni birlashtirish"
            >
              🔀 Takroriylar
            </Link>

            {/* Sifat filtri */}
            <div className="relative flex-1 sm:flex-initial">
              <select
                value={selectedQuality}
                onChange={(e) => setSelectedQuality(e.target.value)}
                className="w-full sm:w-auto h-10 pl-3 pr-8 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs font-medium text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))] cursor-pointer"
              >
                <option value="ALL">Sifat: Barchasi</option>
                <option value="QUALIFIED">✅ Sifatli</option>
                <option value="UNQUALIFIED">❌ Sifatsiz</option>
                <option value="UNRATED">❔ Baholanmagan</option>
              </select>
            </div>

            {/* Course Filter */}
            <div className="relative flex-1 sm:flex-initial">
              <select
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value)}
                className="w-full sm:w-auto h-10 pl-3 pr-8 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs font-medium text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-[hsl(var(--ring))] cursor-pointer max-w-[180px] truncate"
              >
                <option value="ALL">Kurs: Barchasi</option>
                {uniqueCourses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Reset button if active */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="flex items-center gap-1.5 px-3 h-10 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/20 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors shrink-0"
                title="Filtrlarni tozalash"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tozalash</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter status / count indicator */}
        <div className="flex items-center justify-between px-1 pt-1 text-xs text-[hsl(var(--muted-foreground))]">
          <span>
            {hasActiveFilters ? (
              <>
                Filtrlangan: <strong className="text-[hsl(var(--foreground))]">{filteredLeads.length}</strong> / {leads.length} ta lead
              </>
            ) : (
              <>
                Jami: <strong className="text-[hsl(var(--foreground))]">{leads.length}</strong> ta lead
              </>
            )}
          </span>
          {hasActiveFilters && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium flex items-center gap-1">
              <Filter className="w-3 h-3" />
              Filtr faol
            </span>
          )}
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-3 border-[hsl(var(--primary))] border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-[hsl(var(--muted-foreground))]">
              Leadlar yuklanmoqda...
            </p>
          </div>
        </div>
      )}

      {/* Kanban View */}
      {!loading && viewMode === "kanban" && (
        <>
        {/* Telefon: holat yorliqlari — bitta ustun ko‘rinadi */}
        <div className="lg:hidden flex gap-2 overflow-x-auto pb-1 -mx-3 px-3 scrollbar-none sticky top-0 z-10 bg-[hsl(var(--background))] py-2">
          {columns.map((col) => {
            const n = filteredLeads.filter((l) => columnKey(l) === col.key).length;
            const on = activeMobileKey === col.key;
            return (
              <button
                key={col.key}
                type="button"
                onClick={() => setMobileColumn(col.key)}
                className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${on ? "bg-[hsl(var(--primary))] text-white border-[hsl(var(--primary))]" : "bg-[hsl(var(--card))] border-[hsl(var(--border))] text-[hsl(var(--foreground))]"}`}
              >
                {col.title} <span className={on ? "text-white/80" : "text-[hsl(var(--muted-foreground))]"}>{n}</span>
              </button>
            );
          })}
        </div>
        <div className="flex gap-5 lg:overflow-x-auto pb-8 pt-1 items-start lg:min-h-[620px] scrollbar-thin">
          {columns.map((col) => {
            const colLeads = filteredLeads.filter(
              (l) => columnKey(l) === col.key
            );

            // SPECIAL SORTING FOR CALLBACK COLUMN:
            // "qaysi biriga oz vaqt qolgan bo'lsa o'sha birinchiga chiqib qolishi kerak!"
            if (col.status === "CALLBACK") {
              colLeads.sort((a, b) => {
                if (a.nextContactDate && !b.nextContactDate) return -1;
                if (!a.nextContactDate && b.nextContactDate) return 1;
                if (!a.nextContactDate && !b.nextContactDate) return 0;
                return (
                  new Date(a.nextContactDate!).getTime() -
                  new Date(b.nextContactDate!).getTime()
                );
              });
            }

            const isOver = dragOverColumn === col.key;
            const ColIcon = col.icon;

            return (
              <div
                key={col.key}
                className={`${activeMobileKey === col.key ? "flex" : "hidden lg:flex"} flex-col rounded-2xl border-t-[3px] ${
                  col.borderColor
                } border border-[hsl(var(--border))] bg-gradient-to-b ${
                  col.color
                } w-full lg:w-[330px] lg:min-w-[330px] lg:max-w-[330px] shrink-0 p-3 sm:p-4 shadow-sm transition-all duration-200 ${
                  isOver
                    ? "ring-2 ring-[hsl(var(--primary))] ring-offset-2 ring-offset-[hsl(var(--background))] scale-[1.01]"
                    : ""
                }`}
                onDragOver={(e) => handleDragOver(e, col.key)}
                onDragLeave={() => setDragOverColumn(null)}
                onDrop={(e) => handleDrop(e, col)}
              >
                {/* Column Header */}
                <div className="flex items-center justify-between mb-3.5 pb-2.5 border-b border-[hsl(var(--border))]">
                  <div className="flex items-center gap-2">
                    <ColIcon className="w-4 h-4 text-[hsl(var(--muted-foreground))]" />
                    <span className="text-sm font-bold text-[hsl(var(--foreground))]">
                      {col.title}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${col.badgeBg}`}
                  >
                    {colLeads.length}
                  </span>
                </div>

                {/* Subtitle / Sorting tip for CALLBACK */}
                {col.status === "CALLBACK" && colLeads.length > 0 && (
                  <div className="mb-3 text-[11px] text-amber-700 dark:text-amber-400 font-semibold flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-500/10">
                    <Timer className="w-3.5 h-3.5 shrink-0" />
                    <span>Eng yaqini tepada tartiblangan</span>
                  </div>
                )}

                {/* Cards */}
                <div className="space-y-3.5 flex-1 min-h-[120px]">
                  {colLeads.length === 0 ? (
                    <div
                      className={`p-6 text-center text-xs text-[hsl(var(--muted-foreground))] border-2 border-dashed rounded-2xl transition-colors bg-[hsl(var(--background))]/50 flex flex-col items-center justify-center gap-1.5 min-h-[120px] ${
                        isOver
                          ? "border-[hsl(var(--primary))] bg-[hsl(var(--primary))]/5"
                          : "border-[hsl(var(--border))]"
                      }`}
                    >
                      <span className="text-base">📭</span>
                      <span>{isOver ? "Bu yerga tashlang" : "Leadlar yo'q"}</span>
                    </div>
                  ) : (
                    colLeads.map((lead) => {
                      const cbInfo =
                        col.status === "CALLBACK"
                          ? getCallbackRemainingInfo(lead.nextContactDate)
                          : null;

                      return (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, lead)}
                          onDragEnd={handleDragEnd}
                          onClick={() => {
                            if (!isDraggingRef.current) {
                              setSelectedDetailLead(lead);
                            }
                          }}
                          className={`p-4 rounded-2xl bg-[hsl(var(--card))] border ${
                            cbInfo?.cardBorder || "border-[hsl(var(--border))]"
                          } shadow-sm hover:shadow-xl hover:border-[hsl(var(--primary))]/50 transition-all duration-200 space-y-3 group cursor-pointer active:cursor-grabbing hover:-translate-y-0.5 ${
                            draggedLead?.id === lead.id
                              ? "opacity-40 scale-95"
                              : ""
                          }`}
                        >
                          {/* Card header */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 flex-1 min-w-0">
                              <GripVertical className="w-4 h-4 text-[hsl(var(--muted-foreground))] mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0 cursor-grab" />
                              <div className="min-w-0 flex-1">
                                <h4 className="text-sm font-bold text-[hsl(var(--foreground))] truncate group-hover:text-[hsl(var(--primary))] transition-colors">
                                  {lead.fullName}
                                </h4>
                                <div className="mt-1 flex items-center gap-2">
                                  <a
                                    href={`tel:${lead.phone}`}
                                    className="inline-flex items-center gap-1 text-xs text-[hsl(var(--primary))] bg-[hsl(var(--primary))]/10 hover:bg-[hsl(var(--primary))]/20 px-2 py-0.5 rounded-lg font-mono font-medium transition-colors"
                                    onClick={(e) => e.stopPropagation()}
                                    title="Qo'ng'iroq qilish"
                                  >
                                    <Phone className="w-3 h-3" />
                                    <span>{lead.phone}</span>
                                  </a>
                                </div>
                              </div>
                            </div>
                            <span
                              className={`text-[10px] px-2.5 py-1 rounded-lg font-semibold shrink-0 uppercase tracking-wide border ${getSourceBadgeStyle(
                                lead.source
                              )}`}
                            >
                              {lead.source}
                            </span>
                          </div>

                          {(lead.quality === "QUALIFIED" || lead.quality === "UNQUALIFIED" || lead.campaign) && (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <QualityBadge quality={lead.quality} />
                              {lead.campaign && (
                                <span className="text-[10px] text-[hsl(var(--muted-foreground))] truncate" title={lead.campaign}>
                                  📣 {lead.campaign}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Course */}
                          <div className="flex items-center gap-1.5 text-xs text-[hsl(var(--foreground))] bg-[hsl(var(--muted))]/70 px-2.5 py-1.5 rounded-xl font-medium">
                            <BookOpen className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))] shrink-0" />
                            <span className="truncate">{lead.course}</span>
                          </div>

                          {/* Operator Assignment / Claim Button */}
                          {!lead.isClaimed ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleClaimLead(lead.id);
                              }}
                              className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold shadow-sm shadow-blue-500/25 flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
                            >
                              <Target className="w-3.5 h-3.5" />
                              🎯 O&apos;zimga olish
                            </button>
                          ) : lead.isMine ? (
                            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                              <span className="flex items-center gap-1.5">
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                                Sizga biriktirilgan
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUnclaimLead(lead.id);
                                }}
                                className="text-[10px] text-rose-500 hover:underline font-semibold"
                                title="Umumiy navbatga qaytarish"
                              >
                                Bo&apos;shatish
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[hsl(var(--muted))]/70 text-[hsl(var(--muted-foreground))] text-xs font-medium">
                              <User className="w-3.5 h-3.5 text-[hsl(var(--muted-foreground))]" />
                              <span className="truncate">Mas&apos;ul: <strong className="text-[hsl(var(--foreground))]">{lead.operator}</strong></span>
                            </div>
                          )}

                          {/* Special Callback Scheduled Time & Countdown Badge */}
                          {col.status === "CALLBACK" && (
                            <div className="pt-0.5">
                              {cbInfo ? (
                                <div className="space-y-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="text-amber-900 dark:text-amber-200 font-semibold flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                      <span>{cbInfo.formatted}</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openCallbackModal(lead);
                                      }}
                                      className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                                    >
                                      O&apos;zgartirish
                                    </button>
                                  </div>

                                  <div className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 ${cbInfo.badgeStyle}`}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0 animate-pulse" />
                                    <span>{cbInfo.badgeText}</span>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openCallbackModal(lead);
                                  }}
                                  className="w-full py-2 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 border border-dashed border-amber-500/30 transition-colors"
                                >
                                  <CalendarClock className="w-3.5 h-3.5" />
                                  Qayta aloqa vaqtini belgilash
                                </button>
                              )}
                            </div>
                          )}

                          {/* Callback Reason Badge */}
                          {lead.callbackReason && (
                            <div className="text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-500/10 px-2.5 py-1.5 rounded-xl border border-amber-500/20 flex items-center gap-1.5">
                              <span>💡</span>
                              <span className="truncate">{lead.callbackReason}</span>
                            </div>
                          )}

                          {/* Rejection Reason Badge */}
                          {lead.rejectionReason && (
                            <div className="text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 px-2.5 py-1.5 rounded-xl border border-rose-500/20 flex items-center gap-1.5">
                              <span>❌</span>
                              <span className="truncate">{lead.rejectionReason}</span>
                            </div>
                          )}

                          {/* Note */}
                          {lead.lastCallNote && (
                            <div className="text-xs text-[hsl(var(--muted-foreground))] flex items-start gap-1.5 bg-[hsl(var(--muted))]/40 p-2.5 rounded-xl border border-[hsl(var(--border))]/50">
                              <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[hsl(var(--muted-foreground))]" />
                              <p className="line-clamp-2 leading-relaxed">{lead.lastCallNote}</p>
                            </div>
                          )}

                          {/* Footer */}
                          <div className="pt-2.5 border-t border-[hsl(var(--border))] flex items-center justify-between text-xs text-[hsl(var(--muted-foreground))]">
                            <span className="text-[11px] font-medium">{lead.createdAt}</span>

                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={() => setSelectedDetailLead(lead)}
                                className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                                title="Batafsil ma'lumot"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>

                              {/* Callback scheduler icon button */}
                              <button
                                onClick={() => openCallbackModal(lead)}
                                className="p-1.5 rounded-lg hover:bg-amber-500/10 text-amber-600 dark:text-amber-400 transition-colors"
                                title="Qayta aloqa vaqtini belgilash"
                              >
                                <CalendarClock className="w-3.5 h-3.5" />
                              </button>

                              {/* Rejection reason button */}
                              {col.status !== "REJECTED" && (
                                <button
                                  onClick={() => openRejectionModal(lead)}
                                  className="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-500 transition-colors"
                                  title="Rad etish / Yo'qotish sababini kiritish"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Call note button */}
                              <button
                                onClick={() => {
                                  setSelectedLead(lead);
                                  setCallNote(lead.lastCallNote || "");
                                }}
                                className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                                title="Izoh qo'shish"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>

                              {/* Next stage button */}
                              {col.status !== "PAID" && col.status !== "REJECTED" && (
                                <button
                                  onClick={() => {
                                    const currentIndex = columns.findIndex((c) => c.key === col.key);
                                    if (currentIndex < columns.length - 1) {
                                      handleStatusChange(lead.id, columns[currentIndex + 1].status, columns[currentIndex + 1].stageId);
                                    }
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-[hsl(var(--primary))]/10 text-[hsl(var(--primary))] transition-colors"
                                  title="Keyingi bosqichga o'tkazish"
                                >
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
        </>
      )}

      {/* Table View */}
      {!loading && viewMode === "table" && (
        <div className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[hsl(var(--muted))]/50 text-xs uppercase text-[hsl(var(--muted-foreground))] border-b border-[hsl(var(--border))]">
                <tr>
                  <th className="px-6 py-4 font-semibold">O&apos;quvchi</th>
                  <th className="px-6 py-4 font-semibold">Telefon</th>
                  <th className="px-6 py-4 font-semibold">Kurs</th>
                  <th className="px-6 py-4 font-semibold">Holat</th>
                  <th className="px-6 py-4 font-semibold">Qayta aloqa vaqti</th>
                  <th className="px-6 py-4 font-semibold">Mas&apos;ul</th>
                  <th className="px-6 py-4 font-semibold">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[hsl(var(--border))]">
                {filteredLeads.map((lead) => {
                  const col = columns.find((c) => c.key === columnKey(lead));
                  const cbInfo = getCallbackRemainingInfo(lead.nextContactDate);

                  return (
                    <tr
                      key={lead.id}
                      className="hover:bg-[hsl(var(--muted))]/40 transition-colors"
                    >
                      <td className="px-6 py-4 font-medium text-[hsl(var(--foreground))]">
                        {/* Jadvalda ham lid kartasi ochiladi (filtrlar o‘zgarmaydi) */}
                        <button type="button" onClick={() => setSelectedDetailLead(lead)} className="text-left hover:underline hover:text-[hsl(var(--primary))] cursor-pointer" title="Lid kartasini ochish">
                          {lead.fullName}
                        </button>
                      </td>
                      <td className="px-6 py-4">
                        <a
                          href={`tel:${lead.phone}`}
                          className="text-xs font-mono text-[hsl(var(--primary))] hover:underline"
                        >
                          {lead.phone}
                        </a>
                      </td>
                      <td className="px-6 py-4 text-xs text-[hsl(var(--foreground))]">
                        {lead.course}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                            col?.badgeBg || ""
                          }`}
                        >
                          {col?.title || lead.status}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {cbInfo ? (
                          <div className="space-y-1">
                            <span className="text-xs font-semibold block text-[hsl(var(--foreground))]">
                              {cbInfo.formatted}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] inline-flex items-center gap-1 ${cbInfo.badgeStyle}`}
                            >
                              {cbInfo.badgeText}
                            </span>
                          </div>
                        ) : (
                          <button
                            onClick={() => openCallbackModal(lead)}
                            className="text-xs text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--primary))] flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" /> Belgilash
                          </button>
                        )}
                      </td>
                      <td className="px-6 py-4 text-xs">
                        {!lead.isClaimed ? (
                          <button
                            onClick={() => handleClaimLead(lead.id)}
                            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold shadow-sm shadow-blue-500/25 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Target className="w-3.5 h-3.5" />
                            O&apos;zimga olish
                          </button>
                        ) : lead.isMine ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
                              <Check className="w-3 h-3 text-emerald-500" /> Sizda
                            </span>
                            <button
                              onClick={() => handleUnclaimLead(lead.id)}
                              className="text-[10px] text-rose-500 hover:underline font-semibold"
                            >
                              Bo&apos;shatish
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[hsl(var(--muted-foreground))] font-medium flex items-center gap-1">
                            <User className="w-3 h-3 text-[hsl(var(--muted-foreground))]" />
                            {lead.operator}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openCallbackModal(lead)}
                            className="p-1.5 rounded-lg hover:bg-amber-500/10 text-amber-600 transition-colors"
                            title="Qayta aloqa rejalashtirish"
                          >
                            <CalendarClock className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => {
                              setSelectedLead(lead);
                              setCallNote(lead.lastCallNote || "");
                            }}
                            className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors"
                            title="Izoh qo'shish"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>
                          <a
                            href={`tel:${lead.phone}`}
                            className="p-1.5 rounded-lg hover:bg-[hsl(var(--primary))]/10 text-[hsl(var(--primary))] transition-colors"
                            title="Qo'ng'iroq"
                          >
                            <PhoneCall className="w-4 h-4" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: Dedicated Callback Scheduler Modal with 1-Week Dates & 24-Hour Time */}
      {callbackModalLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="w-full max-w-xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-5 my-8">
            {/* Modal Header */}
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <CalendarClock className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[hsl(var(--foreground))]">
                    Qayta aloqa vaqtini belgilash
                  </h3>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {callbackModalLead.fullName} •{" "}
                    <span className="font-mono text-[hsl(var(--primary))] font-semibold">
                      {callbackModalLead.phone}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCallbackModalLead(null)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] text-xl p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveCallback} className="space-y-4">
              {/* Quick Relative Presets */}
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--muted-foreground))] block mb-1.5">
                  Tezkor qo&apos;shish:
                </label>
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => applyQuickPreset(15)}
                    className="py-1.5 px-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/40 hover:bg-[hsl(var(--primary))]/10 hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))] text-xs font-medium transition-all"
                  >
                    +15 daqiqa
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickPreset(30)}
                    className="py-1.5 px-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/40 hover:bg-[hsl(var(--primary))]/10 hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))] text-xs font-medium transition-all"
                  >
                    +30 daqiqa
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickPreset(60)}
                    className="py-1.5 px-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/40 hover:bg-[hsl(var(--primary))]/10 hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))] text-xs font-medium transition-all"
                  >
                    +1 soat
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickPreset(120)}
                    className="py-1.5 px-2 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/40 hover:bg-[hsl(var(--primary))]/10 hover:border-[hsl(var(--primary))] hover:text-[hsl(var(--primary))] text-xs font-medium transition-all"
                  >
                    +2 soat
                  </button>
                </div>
              </div>

              {/* 1. Bir haftalik sanalar (7 Days Picker) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-[hsl(var(--foreground))] flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-amber-500" />
                    1. Sanani tanlang (1 haftalik sanalar):
                  </label>
                  <span className="text-[11px] text-[hsl(var(--muted-foreground))]">
                    Keyingi 7 kun
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {weekDays.map((day) => {
                    const isSelected = selectedCallbackDate === day.dateStr;
                    return (
                      <button
                        key={day.dateStr}
                        type="button"
                        onClick={() => setSelectedCallbackDate(day.dateStr)}
                        className={`flex flex-col items-center justify-center p-2 rounded-xl border transition-all text-center cursor-pointer ${
                          isSelected
                            ? "gradient-primary text-white border-transparent shadow-md shadow-blue-500/25 scale-[1.03] font-bold"
                            : "border-[hsl(var(--border))] bg-[hsl(var(--card))] hover:bg-[hsl(var(--muted))]/60 text-[hsl(var(--foreground))]"
                        }`}
                      >
                        <span
                          className={`text-[10px] uppercase font-semibold ${
                            isSelected
                              ? "text-white/80"
                              : "text-[hsl(var(--muted-foreground))]"
                          }`}
                        >
                          {day.relativeLabel}
                        </span>
                        <span className="text-base font-extrabold my-0.5">
                          {day.dayNumber}
                        </span>
                        <span
                          className={`text-[10px] ${
                            isSelected
                              ? "text-white/90"
                              : "text-[hsl(var(--muted-foreground))]"
                          }`}
                        >
                          {day.monthName.slice(0, 3)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. 24-soatlik vaqtni tanlang (24-Hour Time) */}
              <div className="space-y-2.5">
                <label className="text-xs font-bold text-[hsl(var(--foreground))] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-500" />
                  2. Vaqtni tanlang (24-soatlik format: 00:00 - 23:59):
                </label>

                {/* Hour and Minute Selectors */}
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[hsl(var(--muted))]/40 border border-[hsl(var(--border))]">
                  <div>
                    <label className="text-[11px] font-semibold text-[hsl(var(--muted-foreground))] block mb-1">
                      Soat (00 dan 23 gacha):
                    </label>
                    <select
                      value={selectedCallbackHour}
                      onChange={(e) => setSelectedCallbackHour(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-bold text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                    >
                      {HOURS_24.map((hour) => (
                        <option key={hour} value={hour}>
                          {hour} : 00 (soat)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[hsl(var(--muted-foreground))] block mb-1">
                      Daqiqa (00 - 55):
                    </label>
                    <select
                      value={selectedCallbackMinute}
                      onChange={(e) =>
                        setSelectedCallbackMinute(e.target.value)
                      }
                      className="w-full h-10 px-3 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm font-bold text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                    >
                      {MINUTES.map((min) => (
                        <option key={min} value={min}>
                          {min} daqiqa
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Quick 24-hour time chips */}
                <div>
                  <span className="text-[11px] text-[hsl(var(--muted-foreground))] block mb-1">
                    Ommabop 24-soatlik vaqtlar:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {POPULAR_24H_TIMES.map((timeSlot) => {
                      const [h, m] = timeSlot.split(":");
                      const isSelected =
                        selectedCallbackHour === h &&
                        selectedCallbackMinute === m;
                      return (
                        <button
                          key={timeSlot}
                          type="button"
                          onClick={() => {
                            setSelectedCallbackHour(h);
                            setSelectedCallbackMinute(m);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                            isSelected
                              ? "bg-amber-500 text-white border-amber-600 shadow-sm"
                              : "border-[hsl(var(--border))] bg-[hsl(var(--background))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
                          }`}
                        >
                          {timeSlot}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 3. Realtime Preview Banner */}
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  <Timer className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Belgilangan vaqt:{" "}
                    <b className="underline decoration-amber-500 underline-offset-2">
                      {currentSelectedDayInfo?.formattedText || selectedCallbackDate}, soat {selectedCallbackHour}:{selectedCallbackMinute} (24-soatlik)
                    </b>
                  </span>
                </div>
              </div>

              {/* 4. Callback Sababi (Preset Chips) */}
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1.5">
                  Qayta aloqa sababi:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CALLBACK_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSelectedCallbackReason(r)}
                      className={`text-xs px-2.5 py-1.5 rounded-lg border transition-all cursor-pointer ${
                        selectedCallbackReason === r
                          ? "bg-amber-500 text-white border-amber-600 font-semibold shadow-sm"
                          : "bg-[hsl(var(--muted))]/50 border-[hsl(var(--border))] text-[hsl(var(--foreground))] hover:border-amber-400"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* 5. Operator Izohi */}
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Qo&apos;shimcha izoh (ixtiyoriy)
                </label>
                <textarea
                  rows={2}
                  value={callbackNote}
                  onChange={(e) => setCallbackNote(e.target.value)}
                  placeholder="Masalan: Mijoz hozir band edi, soat 17:00 da qayta qo'ng'iroq qilishni so'radi..."
                  className="w-full p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none resize-none"
                />
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setCallbackModalLead(null)}
                  className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-2 shadow-md shadow-blue-500/20 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isSubmitting ? "Saqlanmoqda..." : "Rejalashtirish"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Dedicated Rejection Reason Modal */}
      {rejectionModalLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="w-full max-w-lg bg-[hsl(var(--card))] border border-rose-500/30 rounded-2xl shadow-2xl p-6 space-y-5 my-8">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <XCircle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[hsl(var(--foreground))]">
                    Leadni rad etish / yo&apos;qotish
                  </h3>
                  <p className="text-xs text-[hsl(var(--muted-foreground))]">
                    {rejectionModalLead.fullName} •{" "}
                    <span className="font-mono text-rose-500 font-semibold">
                      {rejectionModalLead.phone}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRejectionModalLead(null)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] text-xl p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveRejection} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-2">
                  Rad etilish asosiy sababini tanlang:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {REJECTION_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSelectedRejectionReason(r)}
                      className={`text-left text-xs p-2.5 rounded-xl border transition-all cursor-pointer ${
                        selectedRejectionReason === r
                          ? "bg-rose-500/15 border-rose-500 text-rose-700 dark:text-rose-300 font-semibold ring-1 ring-rose-500"
                          : "bg-[hsl(var(--muted))]/30 border-[hsl(var(--border))] text-[hsl(var(--foreground))] hover:border-rose-400"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Qo&apos;shimcha izoh (ixtiyoriy):
                </label>
                <textarea
                  value={rejectionCustomNote}
                  onChange={(e) => setRejectionCustomNote(e.target.value)}
                  rows={2}
                  placeholder="Mijoz nima dedi? Masalan: Narx 600 mingdan qimmatlik qildi..."
                  className="w-full text-xs p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-[hsl(var(--foreground))] focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setRejectionModalLead(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-medium border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                  {isSubmitting ? "Saqlanmoqda..." : "Rad etishni tasdiqlash"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Call Result / Note Modal */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[hsl(var(--foreground))]">
                  Qo&apos;ng&apos;iroq natijasini qayd etish
                </h3>
                <p className="text-xs text-[hsl(var(--muted-foreground))]">
                  {selectedLead.fullName} ({selectedLead.phone})
                </p>
              </div>
              <button
                onClick={() => setSelectedLead(null)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] text-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Operator izohi
                </label>
                <textarea
                  rows={3}
                  value={callNote}
                  onChange={(e) => setCallNote(e.target.value)}
                  placeholder="Mijoz nima dedi? Masalan: Sinov darsiga rozi bo'ldi..."
                  className="w-full p-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none resize-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Holatni o&apos;zgartirish
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleStatusChange(selectedLead.id, "TRIAL_LESSON");
                      setSelectedLead(null);
                    }}
                    className="p-2.5 rounded-xl border border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400 text-xs font-bold hover:bg-emerald-100 transition-colors"
                  >
                    ✓ Sinov darsiga yozildi
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedLead;
                      setSelectedLead(null);
                      openCallbackModal(target);
                    }}
                    className="p-2.5 rounded-xl border border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400 text-xs font-bold hover:bg-amber-100 transition-colors flex items-center justify-center gap-1"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    ↺ Qayta aloqa kerak
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleStatusChange(selectedLead.id, "NO_ANSWER");
                      setSelectedLead(null);
                    }}
                    className="p-2.5 rounded-xl border border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/30 dark:text-orange-400 text-xs font-bold hover:bg-orange-100 transition-colors"
                  >
                    ✗ Javob bermadi
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleStatusChange(selectedLead.id, "REJECTED");
                      setSelectedLead(null);
                    }}
                    className="p-2.5 rounded-xl border border-red-500 bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400 text-xs font-bold hover:bg-red-100 transition-colors"
                  >
                    ✗ Rad etildi
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setSelectedLead(null)}
                  className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={handleSaveCallNote}
                  disabled={isSubmitting}
                  className="px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  Saqlash
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Add New Lead */}
      {isNewLeadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[hsl(var(--foreground))]">
                Yangi lead qo&apos;shish
              </h3>
              <button
                onClick={() => setIsNewLeadOpen(false)}
                className="text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddLead} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  To&apos;liq ism
                </label>
                <input
                  type="text"
                  required
                  placeholder="Masalan: Sardor Azimov"
                  value={newLeadName}
                  onChange={(e) => setNewLeadName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Telefon raqami
                </label>
                <input
                  type="tel"
                  required
                  placeholder="+998 90 123 45 67"
                  value={newLeadPhone}
                  onChange={(e) => setNewLeadPhone(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Qiziqqan kursi
                </label>
                <select
                  value={newLeadCourse}
                  onChange={(e) => setNewLeadCourse(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                >
                  <option>Ingliz tili - IELTS</option>
                  <option>Ingliz tili - General</option>
                  <option>Matematika - Abituriyent</option>
                  <option>Web Dasturlash</option>
                  <option>Arab tili</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  O&apos;qishdan asosiy maqsad / Sabab
                </label>
                <select
                  value={newLeadPurpose}
                  onChange={(e) => setNewLeadPurpose(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                >
                  {LEAD_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[hsl(var(--foreground))] block mb-1">
                  Qayerdan keldi (Manba)
                </label>
                <select
                  value={newLeadSource}
                  onChange={(e) => setNewLeadSource(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none"
                >
                  <option>Instagram</option>
                  <option>Telegram bot</option>
                  <option>Tashqi reklama</option>
                  <option>Tavsiya</option>
                  <option>Facebook</option>
                  <option>Boshqa</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[hsl(var(--border))]">
                <button
                  type="button"
                  onClick={() => setIsNewLeadOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[hsl(var(--border))] text-sm font-medium text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2.5 rounded-xl gradient-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {isSubmitting ? "Saqlanmoqda..." : "Qo'shish"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Lead Detailed View (Batafsil ma'lumot) */}
      {selectedDetailLead && (
        <div className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          {/* Telefonda — to‘liq ekran: sarlavha tepada, amallar pastda doim ko‘rinadi */}
          <div className="w-full max-w-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-none sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[100dvh] sm:h-auto sm:my-8">
            {/* Header */}
            <div className="p-4 sm:p-6 shrink-0 border-b border-[hsl(var(--border))] bg-[hsl(var(--muted))]/30 flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl gradient-primary text-white flex items-center justify-center text-xl font-bold shadow-md shadow-blue-500/20 shrink-0">
                  {selectedDetailLead.fullName
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xl font-bold text-[hsl(var(--foreground))]">
                      {selectedDetailLead.fullName}
                    </h3>
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${getSourceBadgeStyle(
                        selectedDetailLead.source
                      )}`}
                    >
                      {selectedDetailLead.source}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-xs text-[hsl(var(--muted-foreground))] flex-wrap">
                    <a
                      href={`tel:${selectedDetailLead.phone}`}
                      className="text-[hsl(var(--primary))] font-mono font-semibold hover:underline flex items-center gap-1 bg-[hsl(var(--primary))]/10 px-2 py-0.5 rounded-md"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{selectedDetailLead.phone}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(selectedDetailLead.phone);
                        setCopiedPhone(true);
                        setTimeout(() => setCopiedPhone(false), 2000);
                      }}
                      className="hover:text-[hsl(var(--foreground))] flex items-center gap-1 text-[11px] cursor-pointer"
                    >
                      {copiedPhone ? (
                        <span className="text-emerald-600 flex items-center gap-1 font-semibold">
                          <Check className="w-3 h-3" /> Nusxalandi!
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Copy className="w-3 h-3" /> Nusxa olish
                        </span>
                      )}
                    </button>
                    <span>•</span>
                    <span>Qo&apos;shildi: {selectedDetailLead.createdAt}</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setSelectedDetailLead(null)}
                className="w-9 h-9 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] flex items-center justify-center text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 overflow-y-auto flex-1 sm:flex-none sm:max-h-[70vh]">
              {/* Pipeline Status Stepper */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--muted-foreground))] block mb-2.5">
                  Bosqich / Holatni o&apos;zgartirish
                </label>
                <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
                  {columns.map((col, idx) => {
                    const isCurrent = columnKey(selectedDetailLead) === col.key;
                    return (
                      <button
                        key={col.key}
                        type="button"
                        onClick={async () => {
                          if (col.status === "CALLBACK" && !col.stageId) {
                            const target = selectedDetailLead;
                            setSelectedDetailLead(null);
                            openCallbackModal(target);
                            return;
                          }
                          if (col.status === "REJECTED" && !col.stageId) {
                            const target = selectedDetailLead;
                            setSelectedDetailLead(null);
                            openRejectionModal(target);
                            return;
                          }
                          await handleStatusChange(selectedDetailLead.id, col.status, col.stageId);
                          setSelectedDetailLead({
                            ...selectedDetailLead,
                            status: col.status,
                            stageId: col.stageId,
                          });
                        }}
                        className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                          isCurrent
                            ? "bg-[hsl(var(--primary))] text-white shadow-md shadow-blue-500/20 ring-2 ring-[hsl(var(--primary))] ring-offset-2 ring-offset-[hsl(var(--background))]"
                            : "border border-[hsl(var(--border))] bg-[hsl(var(--muted))]/50 hover:bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
                        }`}
                      >
                        <span>{idx + 1}.</span>
                        <span>{col.title}</span>
                        {isCurrent && <Check className="w-3.5 h-3.5 ml-0.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Key Lead Info Grid */}
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                <div className="p-3.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
                  <div className="text-xs text-[hsl(var(--muted-foreground))] font-medium mb-1">
                    Qiziqqan kursi
                  </div>
                  <div className="text-sm font-bold text-[hsl(var(--foreground))] flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[hsl(var(--primary))]" />
                    <span>{selectedDetailLead.course}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
                  <div className="text-xs text-[hsl(var(--muted-foreground))] font-medium mb-1">
                    Mas&apos;ul operator
                  </div>
                  <div className="text-sm font-bold text-[hsl(var(--foreground))] flex items-center gap-2">
                    <User className="w-4 h-4 text-emerald-500" />
                    <span>{selectedDetailLead.operator || "Call Center"}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
                  <div className="text-xs text-[hsl(var(--muted-foreground))] font-medium mb-1">
                    Mijoz kelgan manba
                  </div>
                  <div className="text-sm font-bold text-[hsl(var(--foreground))] flex items-center gap-2">
                    <Tag className="w-4 h-4 text-purple-500" />
                    <span>{selectedDetailLead.source}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))]">
                  <div className="text-xs text-[hsl(var(--muted-foreground))] font-medium mb-1">
                    Joriy holati
                  </div>
                  <div className="text-sm font-bold text-[hsl(var(--foreground))] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <span>
                      {columns.find((c) => c.key === columnKey(selectedDetailLead))?.title ||
                        selectedDetailLead.status}
                    </span>
                  </div>
                </div>
              </div>

              <LeadInsights
                key={selectedDetailLead.id}
                leadId={selectedDetailLead.id}
                apiBase="/api/v1/call-center/leads"
                onQualityChange={(q) => setLeads((prev) => prev.map((l) => (l.id === selectedDetailLead.id ? { ...l, quality: q } : l)))}
              />

              {/* Student Conversion & Mobile Access Section */}
              <div className="p-4 rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-500/10 via-indigo-500/5 to-purple-500/10 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
                      🎓
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-[hsl(var(--foreground))]">
                        {MOBILE_APP_CONNECTED ? <>O&apos;quvchiga aylantirish & Mobil ilovaga kirish</> : <>O&apos;quvchiga aylantirish</>}
                      </h4>
                      <p className="text-[11px] text-[hsl(var(--muted-foreground))]">
                        {MOBILE_APP_CONNECTED
                          ? "Talabaga login (telefon) va standart parol berib, SMS yuborish"
                          : "Lid o'quvchilar ro'yxatiga qo'shiladi; guruh tanlansa — ustozga so'rov ketadi"}
                      </p>
                    </div>
                  </div>

                  {selectedDetailLead.status === "REGISTERED" && (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      Ro&apos;yxatdan o&apos;tgan
                    </span>
                  )}
                </div>

                {convertResult ? (
                  <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5 animate-fade-in">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        O&apos;quvchi hisobi yaratildi
                        {!MOBILE_APP_CONNECTED ? "" : convertResult.smsStatus === "sent"
                          ? " va SMS yuborildi!"
                          : convertResult.smsStatus === "skipped"
                            ? " — SMS xizmati sozlanmagan, login/parolni qo'lda bering"
                            : " — SMS yuborilmadi, login/parolni qo'lda bering"}
                      </span>
                    </div>

                    {MOBILE_APP_CONNECTED && <>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2.5 rounded-lg bg-[hsl(var(--card))] border border-[hsl(var(--border))] flex items-center justify-between">
                        <div>
                          <span className="text-[10px] text-[hsl(var(--muted-foreground))] block">Login (Telefon):</span>
                          <span className="font-mono font-bold text-[hsl(var(--foreground))]">{convertResult.login}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(convertResult.login);
                            setCopiedLogin(true);
                            setTimeout(() => setCopiedLogin(false), 2000);
                          }}
                          className="p-1.5 rounded-md hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
                          title="Nusxa olish"
                        >
                          {copiedLogin ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      <div className="p-2.5 rounded-lg bg-[hsl(var(--card))] border border-[hsl(var(--border))] flex items-center justify-between">
                        <div>
                          <span className="text-[10px] text-[hsl(var(--muted-foreground))] block">Standart Parol:</span>
                          <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{convertResult.password}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(convertResult.password);
                            setCopiedPass(true);
                            setTimeout(() => setCopiedPass(false), 2000);
                          }}
                          className="p-1.5 rounded-md hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
                          title="Nusxa olish"
                        >
                          {copiedPass ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] text-[hsl(var(--muted-foreground))] bg-[hsl(var(--card))]/60 p-2 rounded-lg border border-[hsl(var(--border))]">
                      📲 <b>SMS matni:</b> {convertResult.smsMessage}
                    </div>
                    </>}
                    {convertResult.groupRequest && (
                      <div
                        className={`text-[11px] p-2 rounded-lg border ${
                          convertResult.groupRequest === "pending"
                            ? "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-300"
                            : "bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-300"
                        }`}
                      >
                        {convertResult.groupRequest === "pending"
                          ? "⏳ Guruhga qo‘shish so‘rovi ustozga yuborildi — ustoz tasdiqlagach o‘quvchi guruhga qo‘shiladi. Holatini «Guruh so‘rovlari» bo‘limida ko‘ring."
                          : `Guruh so‘rovi yuborilmadi: ${convertResult.groupRequest}`}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {MOBILE_APP_CONNECTED && <div>
                      <div className="flex items-center justify-between text-xs font-semibold text-[hsl(var(--foreground))] mb-1.5">
                        <span>Standart parollardan birini tanlang:</span>
                        <button
                          type="button"
                          onClick={() => {
                            const fresh = generatePasswords(4);
                          setPasswordSuggestions(fresh);
                          const randomPass = fresh[0];
                            setChosenPassword(randomPass);
                          }}
                          className="text-[11px] text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          🎲 Yangi parollar
                        </button>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                        {STANDARD_PASSWORDS.map((pwd) => (
                          <button
                            key={pwd}
                            type="button"
                            onClick={() => setChosenPassword(pwd)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold transition-all border text-center ${
                              chosenPassword === pwd
                                ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                                : "bg-[hsl(var(--card))] text-[hsl(var(--foreground))] border-[hsl(var(--border))] hover:border-blue-400"
                            }`}
                          >
                            {pwd}
                          </button>
                        ))}
                      </div>
                    </div>}

                    {groupOptions.length > 0 && (
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[hsl(var(--foreground))] block">
                          Guruh (ixtiyoriy) — ustoz tasdiqlagach qo‘shiladi
                          <select
                            value={chosenGroup}
                            onChange={(e) => setChosenGroup(e.target.value)}
                            className="mt-1 w-full h-9 px-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-xs font-normal"
                          >
                            <option value="">Hozircha guruhsiz</option>
                            {groupOptions.map((g) => (
                              <option key={g.id} value={g.id} disabled={g.free <= 0}>
                                {g.name} · {g.teacher} · {g.free > 0 ? `${g.free} joy` : "joy yo‘q"}
                              </option>
                            ))}
                          </select>
                        </label>
                        {chosenGroup && (
                          <input
                            value={groupNote}
                            onChange={(e) => setGroupNote(e.target.value)}
                            maxLength={300}
                            placeholder="Ustozga izoh: masalan, 1 oylik to‘lov qildi, darajasi A1"
                            className="w-full h-9 px-2.5 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-xs"
                          />
                        )}
                      </div>
                    )}

                    {MOBILE_APP_CONNECTED && <div className="p-2.5 rounded-xl bg-[hsl(var(--background))] border border-[hsl(var(--border))] text-[11px] text-[hsl(var(--muted-foreground))] space-y-1">
                      <div className="font-semibold text-[hsl(var(--foreground))] flex items-center gap-1">
                        <span>✉️ SMS xabarnoma ko&apos;rinishi:</span>
                      </div>
                      <p className="font-mono text-[10px] leading-relaxed">
                        Assalomu alaykum! Alif Academy&apos;ga xush kelibsiz!<br />
                        Login: <b>{selectedDetailLead.phone}</b><br />
                        Parol: <b className="text-blue-600">{chosenPassword}</b><br />
                        Ilovani yuklab oling va tizimga kiring.
                      </p>
                    </div>}

                    <button
                      type="button"
                      onClick={handleConvertToStudent}
                      disabled={isConverting}
                      className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isConverting ? (
                        <span>{MOBILE_APP_CONNECTED ? "Yaratilmoqda va SMS yuborilmoqda..." : "Yaratilmoqda..."}</span>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{MOBILE_APP_CONNECTED ? "O'quvchiga aylantirish va SMS jo'natish" : "O'quvchiga aylantirish"}</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Callback Info Banner if scheduled */}
              {selectedDetailLead.nextContactDate && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                        <Timer className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs text-amber-900/80 dark:text-amber-300/80 font-medium">
                          Qayta aloqa rejalashtirilgan
                        </div>
                        <div className="text-sm font-bold text-amber-950 dark:text-amber-100">
                          {getCallbackRemainingInfo(selectedDetailLead.nextContactDate)?.formatted}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedDetailLead;
                        setSelectedDetailLead(null);
                        openCallbackModal(target);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 transition-colors shadow-sm cursor-pointer"
                    >
                      Vaqtni o&apos;zgartirish
                    </button>
                  </div>

                  {selectedDetailLead.callbackReason && (
                    <div className="text-xs text-amber-900 dark:text-amber-200 font-medium pt-1 border-t border-amber-500/20 flex items-center gap-2">
                      <span>💡 Sabab:</span>
                      <span className="font-bold">{selectedDetailLead.callbackReason}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Rejection Info Banner if rejected */}
              {selectedDetailLead.rejectionReason && (
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                      <XCircle className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs text-rose-900/80 dark:text-rose-300/80 font-medium">
                        Rad etilgan / Yo&apos;qotilgan sababi
                      </div>
                      <div className="text-sm font-bold text-rose-950 dark:text-rose-100">
                        {selectedDetailLead.rejectionReason}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Notes & History */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">
                    Izohlar va Mijoz Maqsadi
                  </label>
                  {selectedDetailLead.lastCallNote && (
                    <span className="text-[11px] text-[hsl(var(--muted-foreground))]">
                      Saqlangan
                    </span>
                  )}
                </div>

                <textarea
                  rows={3}
                  value={detailNoteInput}
                  onChange={(e) => setDetailNoteInput(e.target.value)}
                  placeholder="Mijoz haqida qaydlar, suhbat tafsilotlari..."
                  className="w-full p-3.5 rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-sm text-[hsl(var(--foreground))] focus:ring-2 focus:ring-[hsl(var(--ring))] outline-none resize-none leading-relaxed"
                />

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isSubmitting || detailNoteInput === (selectedDetailLead.lastCallNote || "")}
                    onClick={async () => {
                      setIsSubmitting(true);
                      try {
                        const res = await fetch(`/api/v1/call-center/leads/${selectedDetailLead.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ note: detailNoteInput }),
                        });
                        if (res.ok) {
                          setLeads(
                            leads.map((l) =>
                              l.id === selectedDetailLead.id ? { ...l, lastCallNote: detailNoteInput } : l
                            )
                          );
                          setSelectedDetailLead({ ...selectedDetailLead, lastCallNote: detailNoteInput });
                        }
                      } catch (err) {
                        console.error(err);
                      } finally {
                        setIsSubmitting(false);
                      }
                    }}
                    className="px-4 py-2 rounded-xl gradient-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-all cursor-pointer shadow-sm"
                  >
                    {isSubmitting ? "Saqlanmoqda..." : "Izohni saqlash"}
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="p-3 sm:p-4 shrink-0 border-t border-[hsl(var(--border))] bg-[hsl(var(--muted))]/20 flex items-center justify-between flex-wrap gap-2" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
              <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto">
                <a
                  href={`tel:${selectedDetailLead.phone}`}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Qo&apos;ng&apos;iroq qilish</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    const target = selectedDetailLead;
                    setSelectedDetailLead(null);
                    openCallbackModal(target);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Qayta aloqa belgilash</span>
                </button>

                {getColumnStatus(selectedDetailLead.status) !== "REJECTED" && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedDetailLead;
                      setSelectedDetailLead(null);
                      openRejectionModal(target);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Rad etish</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedDetailLead(null)}
                className="px-5 py-2.5 rounded-xl border border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))] text-xs font-semibold text-[hsl(var(--foreground))] transition-colors cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Visual Auto-Scroll Assist Overlay during Drag */}
      {draggedLead && (
        <>
          {/* Top Edge Scroll Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              const mainEl = document.querySelector("main");
              if (mainEl) mainEl.scrollTop -= 35;
            }}
            className="fixed top-0 left-0 lg:left-64 right-0 h-16 z-40 bg-gradient-to-b from-blue-600/20 via-blue-500/10 to-transparent flex items-center justify-center pointer-events-auto transition-all"
          >
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold shadow-lg animate-pulse">
              <ArrowUp className="w-3.5 h-3.5" />
              <span>Tepaga surish</span>
            </div>
          </div>

          {/* Bottom Edge Scroll Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              const mainEl = document.querySelector("main");
              if (mainEl) mainEl.scrollTop += 35;
            }}
            className="fixed bottom-0 left-0 lg:left-64 right-0 h-20 z-40 bg-gradient-to-t from-blue-600/25 via-blue-500/10 to-transparent flex items-end justify-center pb-3 pointer-events-auto transition-all"
          >
            <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-600 text-white text-xs font-semibold shadow-xl animate-bounce">
              <ArrowDown className="w-4 h-4" />
              <span>Pastdagi ustunlarga surish (kursorni bu yerga yaqinlashtiring yoki g&apos;ildirakni aylantiring)</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
