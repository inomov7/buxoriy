import { Prisma, PrismaClient } from "@prisma/client";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { verifyToken } from "@/lib/jwt";

/**
 * Ko‘p markazli platforma: har bir so‘rov qaysi o‘quv markaziga tegishli ekanini
 * so‘rovning o‘z tokenidan aniqlaydi va Prisma so‘rovlarini shu markaz bilan cheklaydi.
 *
 * - Ildiz jadvallarda `centerId` ustuni bor (ROOT_MODELS) — yaratishda avtomatik qo‘yiladi.
 * - Qolgan jadvallar ildizga bog‘lanish orqali filtrlanadi (CHILD_PATHS), ular ustun talab qilmaydi.
 * - Token bo‘lmasa (login, cron, webhook, ommaviy sahifalar) yoki CREATOR bo‘lsa — cheklov yo‘q ("tizim").
 */

export const DEFAULT_CENTER_ID = "default";

/** `centerId` ustuni bor jadvallar. */
export const ROOT_MODELS = new Set<string>([
  "LeadStage",
  "User",
  "Subject",
  "Course",
  "Lead",
  "SmsLog",
  "Announcement",
  "LivePresentation",
  "FlashcardDeck",
  "PromoCode",
  "VideoRoom",
  "CenterSettings",
  "Branch",
  "Expense",
  "PhoneCall",
  "CustomRole",
  "PlanChangeRequest",
  "Room",
  "WaitlistEntry",
  "Survey",
  "CashShift",
  "Exam",
  "MarketingSpend",
  "StudentFollowUp",
  "SupportTicket",
  "GroupJoinRequest",
  "LeadAdInfo",
  "MetaPage",
  "MetaLeadEvent",
  "MetaConversionConfig",
  "MetaConversionEvent",
  "MetaSettings",
  "AdSpend",
  "InstallmentPlan",
  "MetaAudience",
  "MetaConversation",
  "CallReview",
  "LeadApiKey",
  "CenterPayout",
]);

type Filter = (centerId: string) => Record<string, unknown>;
const viaUser: Filter = (c) => ({ user: { centerId: c } });
const viaStudent: Filter = (c) => ({ student: { user: { centerId: c } } });
const viaGroup: Filter = (c) => ({ group: { course: { centerId: c } } });

/** Ustuni yo‘q jadvallar: ildizgacha bo‘lgan bog‘lanish. */
const CHILD_PATHS: Record<string, Filter> = {
  CourseTariff: (c) => ({ course: { centerId: c } }),
  Installment: (c) => ({ plan: { centerId: c } }),
  MetaMessage: (c) => ({ conversation: { centerId: c } }),
  SurveyResponse: (c) => ({ survey: { centerId: c } }),
  ExamResult: (c) => ({ exam: { centerId: c } }),
  SupportMessage: (c) => ({ ticket: { centerId: c } }),
  LessonOverride: viaGroup,
  UserSession: viaUser,
  Teacher: viaUser,
  Student: viaUser,
  CallCenterOperator: viaUser,
  ChatMember: viaUser,
  VideoParticipant: viaUser,
  Notification: viaUser,
  AuditLog: viaUser,
  PasswordReset: viaUser,
  TeacherSubject: (c) => ({ teacher: { user: { centerId: c } } }),
  LeadActivity: (c) => ({ lead: { centerId: c } }),
  Callback: (c) => ({ lead: { centerId: c } }),
  Group: (c) => ({ course: { centerId: c } }),
  GroupStudent: viaGroup,
  Schedule: viaGroup,
  Lesson: viaGroup,
  ChatRoom: viaGroup,
  Homework: viaGroup,
  LessonRecording: viaGroup,
  Message: (c) => ({ chatRoom: { group: { course: { centerId: c } } } }),
  MessageAttachment: (c) => ({ message: { chatRoom: { group: { course: { centerId: c } } } } }),
  LibraryFile: (c) => ({ course: { centerId: c } }),
  Attendance: viaStudent,
  Grade: viaStudent,
  Subscription: viaStudent,
  Payment: viaStudent,
  PaymentInvoice: viaStudent,
  HomeworkSubmission: viaStudent,
  XpEvent: viaStudent,
  StudentGoal: viaStudent,
  FlashcardReview: viaStudent,
  PracticeSession: viaStudent,
  LessonNote: viaStudent,
  AbsenceNotice: viaStudent,
  DirectThread: viaStudent,
  PromoRedemption: viaStudent,
  Certificate: viaStudent,
  PlacementResult: viaStudent,
  DirectMessage: (c) => ({ thread: { student: { user: { centerId: c } } } }),
  Flashcard: (c) => ({ deck: { centerId: c } }),
  Referral: (c) => ({ referrer: { user: { centerId: c } } }),
  ParentLink: viaStudent,
  TelegramLink: viaUser,
  TwoFactorCode: viaUser,
  SalaryRule: (c) => ({ teacher: { user: { centerId: c } } }),
  SalaryPayout: (c) => ({ teacher: { user: { centerId: c } } }),
};

export function tenantFilter(model: string, centerId: string): Record<string, unknown> | null {
  if (ROOT_MODELS.has(model)) return { centerId };
  const path = CHILD_PATHS[model];
  return path ? path(centerId) : null;
}

// Tenant aniqlash uchun ichki so‘rovlar cheklanmagan mijoz orqali (aks holda o‘ziga qaytib chaqiradi)
let lookupClient: PrismaClient | null = null;
export function setLookupClient(client: PrismaClient) {
  lookupClient = client;
}

const userCenterCache = new Map<string, string | null>();
const requestCache = new WeakMap<object, Promise<string | null>>();

function tokenFrom(h: Headers): string | null {
  const auth = h.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  const cookie = h.get("cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === "auth-token") return decodeURIComponent(v.join("="));
  }
  return null;
}

async function resolveFromHeaders(h: Headers): Promise<string | null> {
  const token = tokenFrom(h);
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload) return null;
  if (payload.role === "CREATOR") return null;
  if (payload.centerId) return payload.centerId;
  // Ko‘p markazli versiyadan oldin berilgan token — markazni bazadan olamiz
  if (userCenterCache.has(payload.userId)) return userCenterCache.get(payload.userId) ?? null;
  const user = await lookupClient?.user.findUnique({ where: { id: payload.userId }, select: { centerId: true } });
  const centerId = user?.centerId ?? null;
  userCenterCache.set(payload.userId, centerId);
  return centerId;
}

const centerStatusCache = new Map<string, { active: boolean; at: number }>();

/** Markaz faolmi (Creator to‘xtatgan bo‘lsa — uning barcha loginlari ishlamaydi). 30 soniya keshlanadi. */
export async function isCenterActive(centerId: string | null | undefined): Promise<boolean> {
  if (!centerId) return true;
  const cached = centerStatusCache.get(centerId);
  if (cached && Date.now() - cached.at < 30_000) return cached.active;
  const center = await lookupClient?.center.findUnique({ where: { id: centerId }, select: { status: true } });
  const active = center?.status === "ACTIVE";
  centerStatusCache.set(centerId, { active, at: Date.now() });
  return active;
}

export function invalidateCenterStatus(centerId: string) {
  centerStatusCache.delete(centerId);
}

/**
 * Joriy so‘rovning markazi: string — shu markaz bilan cheklash, null — cheklovsiz (tizim).
 * So‘rovdan tashqarida (cron, instrumentation, skriptlar) har doim null.
 */
export async function currentCenterId(): Promise<string | null> {
  let h: Headers;
  try {
    h = (await headers()) as unknown as Headers;
  } catch (e) {
    // Next'ning ichki "dinamik sahifa" signallari yutib yuborilmasligi kerak
    unstable_rethrow(e);
    return null;
  }
  let pending = requestCache.get(h);
  if (!pending) {
    pending = resolveFromHeaders(h);
    requestCache.set(h, pending);
  }
  return pending;
}

const UNIQUE_OPS = new Set(["findUnique", "findUniqueOrThrow", "update", "delete", "upsert"]);
const WHERE_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
  "upsert",
]);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const asArray = <T>(v: T | T[]) => (Array.isArray(v) ? v : [v]);

/** Model → { relation maydoni → bog‘langan model } (Prisma DMMF'dan). */
const relationMap = new Map<string, Map<string, string>>();
for (const model of Prisma.dmmf.datamodel.models) {
  const rels = new Map<string, string>();
  for (const f of model.fields) if (f.kind === "object") rels.set(f.name, f.type);
  relationMap.set(model.name, rels);
}

/** Yaratilayotgan ildiz yozuvlarga (ichma-ich yaratilganlariga ham) centerId qo‘yadi. */
function stampCreate(model: string, data: unknown, centerId: string) {
  for (const row of asArray(data)) {
    if (!isObj(row)) continue;
    if (ROOT_MODELS.has(model) && row.centerId === undefined) row.centerId = centerId;
    stampNested(model, row, centerId);
  }
}

/** Yangilash/yaratish ma'lumotidagi ichma-ich `create` bloklarini kezib chiqadi. */
function stampNested(model: string, data: Obj, centerId: string) {
  const rels = relationMap.get(model);
  if (!rels) return;
  for (const [field, target] of rels) {
    const op = data[field];
    if (!isObj(op)) continue;
    if (op.create !== undefined) stampCreate(target, op.create, centerId);
    if (isObj(op.createMany)) stampCreate(target, op.createMany.data, centerId);
    for (const c of op.connectOrCreate ? asArray(op.connectOrCreate) : []) {
      if (isObj(c)) stampCreate(target, c.create, centerId);
    }
    for (const u of op.upsert ? asArray(op.upsert) : []) {
      if (isObj(u)) stampCreate(target, u.create, centerId);
    }
    for (const u of op.update ? asArray(op.update) : []) {
      if (isObj(u)) stampNested(target, isObj(u.data) ? u.data : u, centerId);
    }
  }
}

function mergeWhere(where: unknown, filter: Obj, unique: boolean): Obj {
  if (!isObj(where)) return filter;
  if (unique) {
    // Unikal maydon yuqori darajada qolishi shart — filtr AND'ga qo‘shiladi
    const and = where.AND === undefined ? [] : asArray(where.AND);
    return { ...where, AND: [...and, filter] };
  }
  return { AND: [where, filter] };
}

/** Prisma so‘rov argumentlarini joriy markaz bilan cheklaydi (joyida o‘zgartiradi). */
export function scopeArgs(model: string, operation: string, args: Obj, centerId: string): Obj {
  const filter = tenantFilter(model, centerId);
  if (filter && WHERE_OPS.has(operation)) {
    args.where = mergeWhere(args.where, filter, UNIQUE_OPS.has(operation));
  }
  if (operation === "create" || operation === "createMany" || operation === "createManyAndReturn") {
    stampCreate(model, args.data, centerId);
  } else if (operation === "upsert") {
    stampCreate(model, args.create, centerId);
    if (isObj(args.update)) stampNested(model, args.update, centerId);
  } else if ((operation === "update" || operation === "updateMany") && isObj(args.data)) {
    stampNested(model, args.data, centerId);
  }
  return args;
}

/**
 * LiveKit xonasi nomi: markazlar orasida guruh nomlari bir xil bo‘lishi mumkin,
 * shuning uchun xona markaz bilan nomlanadi (mavjud markaz uchun — avvalgidek, prefikssiz).
 * Mavjud markazda nomida `__` bo‘lgan guruh ham prefiks oladi — aks holda "<boshqaMarkazId>__X"
 * deb nomlangan guruh o‘sha markazning xonasiga tushib qolardi.
 */
export function liveKitRoomName(room: string, centerId: string | null): string {
  const id = centerId || DEFAULT_CENTER_ID;
  if (id === DEFAULT_CENTER_ID && !room.includes("__")) return room;
  return `${id}__${room}`;
}
