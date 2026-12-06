// ============================================
// SYSTEM TYPES
// ============================================

export type SystemRole = "OWNER" | "CALL_CENTER" | "TEACHER";

export type LeadStatus =
  | "UNREVIEWED"
  | "NEW"
  | "FIRST_CALL"
  | "NO_ANSWER"
  | "CALLBACK"
  | "IN_PROGRESS"
  | "REJECTED"
  | "PAYMENT_PENDING"
  | "PARTIAL_PAYMENT"
  | "PAID"
  | "TRIAL_LESSON";

export type LeadSource =
  | "INSTAGRAM"
  | "FACEBOOK"
  | "TIKTOK"
  | "TELEGRAM"
  | "PHONE"
  | "WEBSITE"
  | "ADVERTISEMENT"
  | "REFERRAL"
  | "OTHER";

export type PaymentStatus =
  | "PENDING"
  | "SUCCESS"
  | "CANCELLED"
  | "REFUNDED"
  | "PARTIAL";

export type PaymentProvider =
  | "CASH"
  | "CLICK"
  | "PAYME"
  | "BANK_CARD"
  | "OTHER";

export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE";

export type SubscriptionStatus = "ACTIVE" | "EXPIRED" | "CANCELLED";

export type GroupStatus = "ACTIVE" | "INACTIVE" | "COMPLETED";

export type DayOfWeek =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

// ============================================
// USER & AUTH
// ============================================

export interface User {
  id: string;
  phone: string;
  firstName: string;
  lastName: string;
  avatar?: string;
  role: SystemRole;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
}

export interface AuthUser {
  userId: string;
  phone: string;
  role: SystemRole;
  firstName: string;
  lastName: string;
}

// ============================================
// NAVIGATION
// ============================================

export interface NavItem {
  title: string;
  href: string;
  icon: string;
  badge?: number;
  children?: NavItem[];
}

// ============================================
// DASHBOARD
// ============================================

export interface StatCard {
  title: string;
  value: string | number;
  change?: number; // percentage change
  changeLabel?: string;
  icon: string;
  color?: string;
}

// ============================================
// API
// ============================================

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}
