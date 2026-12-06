/**
 * Rollar va ruxsatlar.
 *
 * Asosiy rol (OWNER, CALL_CENTER) kirish huquqini beradi. Xodimga markaz roli (CustomRole) biriktirilsa,
 * u "cheklangan" bo‘ladi: faqat rolidagi ruxsatlar bilan ishlaydi. Rolsiz super admin — to‘liq huquqli.
 * Tekshiruv bitta joyda: so‘rov yo‘li + metodi quyidagi qoidalar jadvaliga solishtiriladi
 * (getSession / authorize / panel sahifalari), har bir route alohida o‘zgartirilmaydi.
 */

export interface PermissionDef {
  key: string;
  label: string;
}

export const PERMISSION_GROUPS: { title: string; items: PermissionDef[] }[] = [
  {
    title: "O‘quvchilar",
    items: [
      { key: "students.view", label: "O‘quvchilarni ko‘rish" },
      { key: "students.manage", label: "Qo‘shish, tahrirlash, import, ota-ona" },
      { key: "students.discount", label: "Shaxsiy chegirma berish" },
    ],
  },
  {
    title: "O‘quv jarayoni",
    items: [
      { key: "groups.manage", label: "Guruhlarni boshqarish" },
      { key: "courses.manage", label: "Kurslar va tariflar" },
      { key: "teachers.manage", label: "Ustozlarni boshqarish" },
      { key: "growth.manage", label: "O‘sish: kartochkalar, promo, takliflar, sertifikat" },
    ],
  },
  {
    title: "Savdo",
    items: [
      { key: "leads.view", label: "Leadlarni ko‘rish" },
      { key: "leads.manage", label: "Leadlar va qayta aloqa bilan ishlash" },
      { key: "calls.view", label: "Qo‘ng‘iroqlar jurnali" },
      { key: "calls.make", label: "Qo‘ng‘iroq qilish (softfon)" },
      { key: "calls.listen", label: "Suhbat yozuvlarini tinglash" },
    ],
  },
  {
    title: "Moliya",
    items: [
      { key: "payments.view", label: "To‘lovlar va abonementlarni ko‘rish" },
      { key: "payments.create", label: "To‘lov qabul qilish" },
      { key: "payments.refund", label: "To‘lovni qaytarish" },
      { key: "finance.view", label: "Moliya va statistika" },
      { key: "finance.manage", label: "Xarajatlar va filiallar" },
      { key: "salaries.manage", label: "Ustozlar oyligi" },
    ],
  },
  {
    title: "Aloqa",
    items: [
      { key: "announcements.send", label: "E'lon va SMS yuborish" },
      { key: "chat.monitor", label: "Guruh chatlarini kuzatish" },
      { key: "messages.reply", label: "Shaxsiy xabarlarga javob" },
      { key: "surveys.manage", label: "So‘rovnomalar va baholar" },
    ],
  },
  {
    title: "Tizim",
    items: [
      { key: "staff.manage", label: "Xodimlarni boshqarish" },
      { key: "settings.manage", label: "Sozlamalar, brend, telefoniya, tarif" },
      { key: "audit.view", label: "Faoliyat tarixi" },
      { key: "sessions.manage", label: "Sessiyalarni boshqarish" },
      { key: "export.data", label: "Ma'lumotlarni Excel’ga eksport" },
    ],
  },
];

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key));
export const isPermission = (k: unknown): k is string => typeof k === "string" && ALL_PERMISSIONS.includes(k);

/** Tayyor shablonlar — super admin bir bosishda rol yaratadi va keyin o‘zgartiradi. */
export const ROLE_PRESETS: { name: string; appliesTo: "OWNER" | "CALL_CENTER"; description: string; perms: string[] }[] = [
  {
    name: "Menejer",
    appliesTo: "OWNER",
    description: "O‘quv jarayoni va savdo, moliyasiz",
    perms: ["students.view", "students.manage", "groups.manage", "courses.manage", "teachers.manage", "growth.manage", "leads.view", "leads.manage", "calls.view", "calls.make", "payments.view", "announcements.send", "chat.monitor", "messages.reply"],
  },
  {
    name: "Buxgalter",
    appliesTo: "OWNER",
    description: "To‘lovlar, moliya va ustozlar oyligi",
    perms: ["students.view", "payments.view", "payments.create", "payments.refund", "finance.view", "finance.manage", "salaries.manage", "export.data"],
  },
  {
    name: "Kassir",
    appliesTo: "OWNER",
    description: "Faqat to‘lov qabul qilish",
    perms: ["students.view", "payments.view", "payments.create"],
  },
  {
    name: "Katta operator",
    appliesTo: "CALL_CENTER",
    description: "Leadlar, qo‘ng‘iroqlar va yozuvlar",
    perms: ["students.view", "leads.view", "leads.manage", "calls.view", "calls.make", "calls.listen", "growth.manage"],
  },
  {
    name: "Stajyor operator",
    appliesTo: "CALL_CENTER",
    description: "Leadlar bilan ishlaydi, yozuvlarsiz",
    perms: ["students.view", "leads.view", "leads.manage", "calls.make"],
  },
];

/** "W" — o‘zgartiruvchi metodlar (POST/PUT/PATCH/DELETE). null ruxsat — hammaga ochiq. */
type Rule = [prefix: string, method: "*" | "GET" | "W" | "POST", perm: string | null];

// Tartib muhim: aniqroq yo‘llar avval
const API_RULES: Rule[] = [
  ["/api/v1/owner/roles", "*", "@full"],
  ["/api/v1/owner/staff", "*", "staff.manage"],
  ["/api/v1/owner/teachers", "GET", null],
  ["/api/v1/owner/teachers", "W", "teachers.manage"],
  ["/api/v1/owner/discounts", "*", "students.discount"],
  ["/api/v1/owner/students/import", "*", "students.manage"],
  ["/api/v1/owner/students", "GET", "students.view"],
  ["/api/v1/owner/students", "W", "students.manage"],
  ["/api/v1/owner/rooms", "GET", null],
  ["/api/v1/owner/rooms", "W", "groups.manage"],
  ["/api/v1/owner/timetable", "GET", null],
  ["/api/v1/owner/overrides", "GET", null],
  ["/api/v1/owner/overrides", "W", "groups.manage"],
  ["/api/v1/owner/groups", "GET", null],
  ["/api/v1/owner/groups", "W", "groups.manage"],
  ["/api/v1/owner/courses", "GET", null],
  ["/api/v1/owner/courses", "W", "courses.manage"],
  ["/api/v1/owner/salaries", "*", "salaries.manage"],
  ["/api/v1/owner/leads", "GET", "leads.view"],
  ["/api/v1/owner/leads", "W", "leads.manage"],
  ["/api/v1/owner/inbox", "GET", "leads.view"],
  ["/api/v1/owner/inbox", "W", "leads.manage"],
  ["/api/v1/owner/automation", "*", "settings.manage"],
  ["/api/v1/owner/call-reviews", "*", "calls.listen"],
  ["/api/v1/owner/payments/options", "GET", null],
  ["/api/v1/owner/payments/quote", "GET", "payments.create"],
  ["/api/v1/owner/payments/", "POST", "payments.refund"], // .../[id]/refund
  ["/api/v1/owner/payments", "GET", "payments.view"],
  ["/api/v1/owner/payments", "W", "payments.create"],
  ["/api/v1/owner/subscriptions/", "W", "students.manage"], // muzlatish, eslatma
  ["/api/v1/owner/subscriptions", "GET", "payments.view"],
  ["/api/v1/owner/debtors", "*", "payments.view"],
  ["/api/v1/owner/cashbox", "*", "payments.create"],
  ["/api/v1/owner/receipts", "*", "payments.view"],
  ["/api/v1/owner/contracts", "*", "students.view"],
  ["/api/v1/owner/waitlist", "GET", "leads.view"],
  ["/api/v1/owner/waitlist", "W", "leads.manage"],
  ["/api/v1/owner/finance", "*", "finance.view"],
  ["/api/v1/owner/online-settlement", "GET", "finance.view"],
  ["/api/v1/owner/statistics", "*", "finance.view"],
  ["/api/v1/owner/expenses", "GET", "finance.view"],
  ["/api/v1/owner/expenses", "W", "finance.manage"],
  ["/api/v1/owner/branches", "GET", null],
  ["/api/v1/owner/branches", "W", "finance.manage"],
  ["/api/v1/owner/announcements", "*", "announcements.send"],
  ["/api/v1/owner/surveys", "*", "surveys.manage"],
  ["/api/v1/owner/chats", "*", "chat.monitor"],
  ["/api/v1/owner/settings", "*", "settings.manage"],
  ["/api/v1/owner/branding", "*", "settings.manage"],
  ["/api/v1/owner/telephony", "*", "settings.manage"],
  ["/api/v1/owner/integrations", "*", "settings.manage"],
  ["/api/v1/owner/operators", "GET", "finance.view"],
  ["/api/v1/owner/operators", "W", "finance.manage"],
  ["/api/v1/owner/installments", "GET", "payments.view"],
  ["/api/v1/owner/installments", "W", "payments.create"],
  ["/api/v1/owner/billing", "*", "settings.manage"],
  ["/api/v1/owner/plan", "*", "settings.manage"],
  ["/api/v1/owner/audit-logs", "*", "audit.view"],
  ["/api/v1/owner/export", "*", "export.data"],
  ["/api/v1/owner/backup", "*", "export.data"],
  ["/api/v1/owner/reports", "*", "export.data"],
  ["/api/v1/owner/marketing", "GET", "finance.view"],
  ["/api/v1/owner/marketing", "W", "finance.manage"],
  ["/api/v1/owner/teacher-performance", "*", "surveys.manage"],
  ["/api/v1/owner/churn", "*", "students.view"],
  ["/api/v1/owner/support", "*", "@full"],
  ["/api/v1/owner/dashboard", "*", null],
  ["/api/v1/sms", "*", "announcements.send"],
  ["/api/v1/sessions/current", "*", null],
  ["/api/v1/sessions", "*", "sessions.manage"],
  ["/api/v1/call-center/leads", "GET", "leads.view"],
  ["/api/v1/call-center/leads", "W", "leads.manage"],
  ["/api/v1/call-center/inbox", "GET", "leads.view"],
  ["/api/v1/call-center/inbox", "W", "leads.manage"],
  ["/api/v1/call-center/script", "GET", null],
  ["/api/v1/call-center/callbacks", "GET", "leads.view"],
  ["/api/v1/call-center/callbacks", "W", "leads.manage"],
  ["/api/v1/telephony/calls/", "GET", "calls.listen"], // .../[id]/recording
  ["/api/v1/telephony/calls", "GET", "calls.view"],
  ["/api/v1/telephony/call", "POST", "calls.make"],
  ["/api/v1/telephony/softphone", "*", "calls.make"],
  // Ruxsat route ichida: ustoz o‘z guruhini, operator o‘z so‘rovini, super admin hammasini
  ["/api/v1/staff/join-requests", "*", null],
  ["/api/v1/staff/students", "GET", "students.view"],
  ["/api/v1/staff/students", "W", "growth.manage"],
  ["/api/v1/staff/direct", "*", "messages.reply"],
  ["/api/v1/staff/leaderboard", "GET", null],
  ["/api/v1/staff/flashcards", "*", "growth.manage"],
  ["/api/v1/staff/promo", "*", "growth.manage"],
  ["/api/v1/staff/referrals", "*", "growth.manage"],
  ["/api/v1/staff/absences", "GET", null],
  ["/api/v1/staff/absences", "W", "students.manage"],
  ["/api/v1/staff/certificates", "*", "growth.manage"],
];

/** Panel sahifalari → kerakli ruxsat(lar)dan biri. Ro‘yxatda yo‘q sahifa — ochiq. */
export const PAGE_RULES: [prefix: string, perms: string[]][] = [
  ["/owner/staff", ["staff.manage"]],
  ["/owner/students", ["students.view"]],
  ["/owner/teachers", ["teachers.manage"]],
  ["/owner/groups", ["groups.manage", "students.view"]],
  ["/owner/timetable", ["groups.manage", "students.view"]],
  ["/owner/exams", ["groups.manage"]],
  ["/owner/courses", ["courses.manage"]],
  ["/owner/leaderboard", ["growth.manage"]],
  ["/owner/absences", ["growth.manage", "students.manage"]],
  ["/owner/flashcards", ["growth.manage"]],
  ["/owner/promo", ["growth.manage"]],
  ["/owner/messages", ["messages.reply"]],
  ["/owner/leads", ["leads.view"]],
  ["/owner/inbox", ["leads.view"]],
  ["/owner/automation", ["settings.manage"]],
  ["/owner/calls", ["calls.view"]],
  ["/owner/payments", ["payments.view"]],
  ["/owner/subscriptions", ["payments.view"]],
  ["/owner/debtors", ["payments.view"]],
  ["/owner/cashbox", ["payments.create"]],
  ["/owner/waitlist", ["leads.view"]],
  ["/call-center/waitlist", ["leads.view"]],
  ["/call-center/debtors", ["payments.view"]],
  ["/owner/finance", ["finance.view"]],
  ["/owner/statistics", ["finance.view"]],
  ["/owner/salaries", ["salaries.manage"]],
  ["/owner/branches", ["finance.manage"]],
  ["/owner/chat-monitoring", ["chat.monitor"]],
  ["/owner/announcements", ["announcements.send"]],
  ["/owner/surveys", ["surveys.manage"]],
  ["/owner/audit-logs", ["audit.view"]],
  ["/owner/reports", ["export.data"]],
  ["/owner/marketing", ["finance.view"]],
  ["/owner/integrations", ["settings.manage"]],
  ["/owner/operators-kpi", ["finance.view"]],
  ["/owner/installments", ["payments.view"]],
  ["/owner/teacher-performance", ["surveys.manage"]],
  ["/owner/churn", ["students.view"]],
  ["/call-center/churn", ["students.view"]],
  // "@full" hech qachon cheklangan rol ruxsatlarida bo‘lmaydi — faqat to‘liq super admin
  ["/owner/support", ["@full"]],
  ["/owner/sessions", ["sessions.manage"]],
  ["/owner/settings", ["settings.manage"]],
  ["/call-center/leads", ["leads.view"]],
  ["/call-center/inbox", ["leads.view"]],
  ["/call-center/callbacks", ["leads.view"]],
  ["/call-center/calls", ["calls.view"]],
  ["/call-center/students", ["students.view"]],
  ["/call-center/referrals", ["growth.manage"]],
  ["/call-center/sessions", ["sessions.manage"]],
];

export interface StaffAccess {
  /** null — to‘liq huquq (rol biriktirilmagan) */
  perms: Set<string> | null;
  roleName: string | null;
}

const matches = (path: string, prefix: string) =>
  prefix.endsWith("/") ? path.startsWith(prefix) : path === prefix || path.startsWith(prefix + "/");

/** API so‘rovi uchun ruxsat: true / false. Cheklanmagan (rolsiz) xodim — doim true. */
export function apiAllowed(access: StaffAccess, path: string, method: string): boolean {
  if (!access.perms) return true;
  const write = method !== "GET" && method !== "HEAD";
  for (const [prefix, m, perm] of API_RULES) {
    if (!matches(path, prefix)) continue;
    if (m === "GET" && write) continue;
    if ((m === "W" || m === "POST") && !write) continue;
    if (perm === null) return true;
    if (perm === "@full") return false;
    return access.perms.has(perm);
  }
  // Ro‘yxatda yo‘q super admin API — cheklangan admin uchun yopiq (yangi bo‘lim avtomatik ochilib qolmasin)
  return !path.startsWith("/api/v1/owner/");
}

export function pageAllowed(access: StaffAccess, path: string): boolean {
  if (!access.perms) return true;
  const rule = PAGE_RULES.find(([prefix]) => matches(path, prefix));
  return !rule || rule[1].some((p) => access.perms!.has(p));
}
