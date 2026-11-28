/**
 * Mijozning haqiqiy IP manzili (limitlar, sessiyalar va audit uchun).
 *
 * `X-Forwarded-For` chapdan o‘ngga to‘ldiriladi: "mijoz yozgan qiymatlar…, proksi qo‘shgan manzil".
 * Chap qismini mijozning o‘zi yozishi mumkin — shuning uchun birinchi qiymatga ishonib bo‘lmaydi
 * (aks holda har so‘rovda boshqa IP yozib, limitlarni chetlab o‘tish mumkin). Manzil o‘ngdan,
 * CRM oldidagi ishonchli proksilar soniga (TRUST_PROXY_HOPS, standart 1 — nginx/caddy) qarab olinadi.
 *
 * Production'da CRM proksi ortida ishlashi shart (HTTPS baribir shuni talab qiladi) va proksi
 * sarlavhani to‘ldirishi kerak, masalan nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`.
 * Next.js bu sarlavha bo‘lmasa, uni soket manzili bilan o‘zi to‘ldiradi.
 */
const HOPS = Math.max(1, Math.floor(Number(process.env.TRUST_PROXY_HOPS ?? 1)) || 1);

export function ipFromHeaders(h: Headers): string | null {
  const chain = (h.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (chain.length) return chain[Math.max(0, chain.length - HOPS)].slice(0, 64);
  return h.get("x-real-ip")?.trim().slice(0, 64) || null;
}
