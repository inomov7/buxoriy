/**
 * Ilova siri (JWT imzosi, HMAC, shifrlash kaliti manbasi).
 *
 * 1) JWT_SECRET (kamida 32 belgi) berilgan bo‘lsa — shu ishlatiladi (tavsiya etiladi).
 * 2) Berilmagan bo‘lsa (masalan, Vercel/Netlify’da hech qanday kalit qo‘shilmagan) — baza ulanish manzilidagi
 *    parol va xostdan olinadi. Bu parol faqat hosting muhitida turadi va bazaning o‘zida saqlanmaydi, shuning
 *    uchun baza nusxasi (dump) o‘g‘irlansa ham sir ochilmaydi. Cheklov: baza paroli almashtirilsa barcha
 *    sessiyalar chiqib ketadi va shifrlangan integratsiya tokenlari (Meta, Telegram…) qayta kiritilishi kerak —
 *    buning oldini olish uchun keyinroq JWT_SECRET va SETTINGS_ENCRYPTION_KEY ni alohida qo‘yish mumkin.
 *
 * Edge (middleware) da ham ishlaydi: faqat URL va satrlar, Node API’si yo‘q.
 */
let cached: string | null | undefined;

function fromDatabaseUrl(): string | null {
  const raw =
    process.env.DATABASE_URL ||
    process.env.NETLIFY_DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING;
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const password = decodeURIComponent(u.password);
    // Qisqa/oddiy parol (lokal "postgres") sir bo‘la olmaydi — u holda JWT_SECRET majburiy
    if (password.length < 12) return null;
    const host = u.hostname.replace("-pooler.", ".");
    return `edu-crm:derived:v1:${decodeURIComponent(u.username)}@${host}:${password}`;
  } catch {
    return null;
  }
}

export function appSecret(): string | null {
  if (cached !== undefined) return cached;
  const env = process.env.JWT_SECRET;
  cached = env && env.length >= 32 ? env : fromDatabaseUrl();
  return cached;
}

/** Sir topilmasa — tushunarli xato. */
export function requireAppSecret(): string {
  const s = appSecret();
  if (!s) throw new Error("JWT_SECRET sozlanmagan (kamida 32 belgi) va baza manzilidan ham olib bo‘lmadi");
  return s;
}
