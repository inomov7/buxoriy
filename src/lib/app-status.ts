/**
 * Mobil ilova (o‘quvchi va ota-ona) holati.
 *
 * Ilova hozircha CRM'ga ulanmagan: o‘quvchi tomoni faqat ilovada bo‘lgan bo‘limlar yopiq —
 * sahifa ochilsa yoki tugma bosilsa "Mobil ilova hali ulanmagan" chiqadi, API esa 503 qaytaradi
 * (middleware). Ilova ulanganda shu kalitni `true` qiling — kod o‘chirilmagan, hammasi qayta ochiladi.
 *
 * Fayl middleware (Edge) va brauzerda ham ishlatiladi — faqat oddiy konstantalar va funksiyalar.
 */
export const MOBILE_APP_CONNECTED = false;

export const APP_NOT_CONNECTED_TEXT = "Mobil ilova hali ulanmagan";
export const APP_NOT_CONNECTED_CODE = "APP_NOT_CONNECTED";

/** O‘quvchi tomoni faqat ilovada bo‘lgan sahifalar. */
const APP_ONLY_PAGES = [
  // Kela olmayman, so‘z kartochkalari, shaxsiy xabarlar, takliflar/promo, so‘rovnomalar
  "/owner/absences",
  "/owner/flashcards",
  "/owner/messages",
  "/owner/promo",
  "/owner/surveys",
  "/call-center/absences",
  "/call-center/referrals",
  "/teacher/absences",
  "/teacher/flashcards",
  "/teacher/messages",
  // Uyga vazifa va guruh chati
  "/teacher/homework",
  "/teacher/chat",
  "/owner/chat-monitoring",
  // Jonli darslar, yozuvlar va kutubxona
  "/teacher/video-lessons",
  "/teacher/library",
  "/teacher/live",
  "/owner/live",
  "/student/live",
];

/** Yuqoridagi bo‘limlar va o‘quvchi akkaunti/QR davomatining API'lari. */
const APP_ONLY_API = [
  "/api/v1/staff/absences",
  "/api/v1/staff/flashcards",
  "/api/v1/staff/direct",
  "/api/v1/staff/promo",
  "/api/v1/staff/referrals",
  "/api/v1/owner/surveys",
  "/api/v1/teacher/homework",
  "/api/v1/teacher/chats",
  "/api/v1/owner/chats",
  "/api/v1/chat/upload",
  "/api/v1/teacher/checkin",
  "/api/v1/livekit",
  "/api/v1/live",
  "/api/v1/teacher/live",
  "/api/v1/teacher/recordings",
  "/api/v1/teacher/video-rooms",
  "/api/v1/teacher/library",
];

/** O‘quvchi akkauntidagi ilovaga kirish bilan bog‘liq amallar (PATCH /api/v1/owner/students/[id]). */
export const APP_ACCOUNT_ACTIONS = ["reset_password", "send_login", "logout_all"];

const matches = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export function isAppOnlyPage(path: string) {
  return !MOBILE_APP_CONNECTED && APP_ONLY_PAGES.some((p) => matches(path, p));
}

export function isAppOnlyApi(path: string) {
  if (MOBILE_APP_CONNECTED) return false;
  // Ota-ona kirishi: /api/v1/owner/students/<id>/parent
  if (/^\/api\/v1\/owner\/students\/[^/]+\/parent(\/|$)/.test(path)) return true;
  return APP_ONLY_API.some((p) => matches(path, p));
}

export function isAppAccountAction(action: unknown) {
  return !MOBILE_APP_CONNECTED && typeof action === "string" && APP_ACCOUNT_ACTIONS.includes(action);
}
