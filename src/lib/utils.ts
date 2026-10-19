import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Pul formatini chiqarish: 500000 → "500 000 so'm"
export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("uz-UZ").format(amount) + " so'm";
}

// Telefon raqamni formatlash: +998901234567 → "+998 90 123 45 67"
export function formatPhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length === 12 && cleaned.startsWith("998")) {
    return `+${cleaned.slice(0, 3)} ${cleaned.slice(3, 5)} ${cleaned.slice(5, 8)} ${cleaned.slice(8, 10)} ${cleaned.slice(10)}`;
  }
  return phone;
}

// Sanani formatlash
export function formatDate(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleDateString("uz-UZ", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// Qisqa sana: "17-sentabr"
export function formatShortDate(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleDateString("uz-UZ", {
    month: "short",
    day: "numeric",
  });
}

// Vaqt: "14:30"
export function formatTime(date: Date | string): string {
  const d = new Date(date);
  return d.toLocaleTimeString("uz-UZ", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Relative vaqt: "5 daqiqa oldin"
export function formatRelativeTime(date: Date | string): string {
  const now = new Date();
  const d = new Date(date);
  const diff = now.getTime() - d.getTime();
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return "hozirgina";
  if (minutes < 60) return `${minutes} daqiqa oldin`;
  if (hours < 24) return `${hours} soat oldin`;
  if (days < 7) return `${days} kun oldin`;
  return formatDate(date);
}

// Ism va familiyaning bosh harflari: "Alisher Valiyev" → "AV"
export function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

// Lead status rangini qaytarish
export function getLeadStatusColor(status: string): string {
  const colors: Record<string, string> = {
    UNREVIEWED: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
    NEW: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    FIRST_CALL: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400",
    NO_ANSWER: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
    CALLBACK: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
    IN_PROGRESS: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
    REJECTED: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    PAYMENT_PENDING: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
    PARTIAL_PAYMENT: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-400",
    PAID: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
    TRIAL_LESSON: "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400",
  };
  return colors[status] || colors.UNREVIEWED;
}

// Lead status nomini o'zbekchaga tarjima
export function getLeadStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    UNREVIEWED: "Ko'rib chiqilmagan",
    NEW: "Yangi lead",
    FIRST_CALL: "Birinchi qo'ng'iroq",
    NO_ANSWER: "Ko'tarmadi",
    CALLBACK: "Qayta aloqa",
    IN_PROGRESS: "Qayta ishlashda",
    REJECTED: "Rad etdi",
    PAYMENT_PENDING: "To'lov kutilmoqda",
    PARTIAL_PAYMENT: "Qisman to'lov",
    PAID: "To'lov qildi",
    TRIAL_LESSON: "Sinov darsi",
  };
  return labels[status] || status;
}

// Payment status
export function getPaymentStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    PENDING: "Kutilmoqda",
    SUCCESS: "Muvaffaqiyatli",
    CANCELLED: "Bekor qilingan",
    REFUNDED: "Qaytarilgan",
    PARTIAL: "Qisman to'langan",
  };
  return labels[status] || status;
}

// Attendance status
export function getAttendanceStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    PRESENT: "Keldi",
    ABSENT: "Kelmadi",
    LATE: "Kechikdi",
  };
  return labels[status] || status;
}
