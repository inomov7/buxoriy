/**
 * Oddiy xotiradagi cheklovchi (bitta server instansiyasi uchun).
 * Bir nechta instansiyada ishlatilsa, Redis kabi umumiy omborga o'tkazish kerak.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

function sweep(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, b] of buckets) if (b.resetAt < now) buckets.delete(k);
}

/** Hozirgi holat: cheklov oshganmi va qancha soniyadan keyin ochiladi. */
export function checkLimit(key: string, max: number): { blocked: boolean; retryAfter: number } {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) return { blocked: false, retryAfter: 0 };
  return { blocked: b.count >= max, retryAfter: Math.ceil((b.resetAt - now) / 1000) };
}

/** Urinishni hisobga oladi. */
export function hit(key: string, windowMs: number) {
  const now = Date.now();
  sweep(now);
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
  } else {
    b.count += 1;
  }
}

export function reset(key: string) {
  buckets.delete(key);
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

const WINDOW = 15 * 60 * 1000;
const MAX_PER_PHONE = 5;
const MAX_PER_IP = 30;

/** Login uchun: raqam yoki IP bloklanganmi. Bloklangan bo'lsa — xato matni. */
export function loginBlocked(req: Request, phone: string): string | null {
  const byPhone = checkLimit(`login:phone:${phone}`, MAX_PER_PHONE);
  const byIp = checkLimit(`login:ip:${clientIp(req)}`, MAX_PER_IP);
  const wait = Math.max(byPhone.blocked ? byPhone.retryAfter : 0, byIp.blocked ? byIp.retryAfter : 0);
  if (!wait) return null;
  return `Juda ko'p noto'g'ri urinish. ${Math.ceil(wait / 60)} daqiqadan so'ng qayta urinib ko'ring`;
}

export function loginFailed(req: Request, phone: string) {
  hit(`login:phone:${phone}`, WINDOW);
  hit(`login:ip:${clientIp(req)}`, WINDOW);
}

export function loginSucceeded(phone: string) {
  reset(`login:phone:${phone}`);
}
