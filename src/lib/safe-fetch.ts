import dns from "dns/promises";
import net from "net";

/**
 * Tashqi havoladan fayl olish (kutubxona materiallari). Havolani foydalanuvchi kiritgani uchun
 * server ichki tarmoqqa (localhost, 10.x, 192.168.x, bulut metadata manzili) so'rov yubormasligi shart.
 */

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6 === "::" || v6 === "::1") return true;
  if (v6.startsWith("::ffff:")) return isPrivateIp(v6.slice(7));
  return v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

export class SafeFetchError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SafeFetchError("Havola noto'g'ri");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new SafeFetchError("Faqat http/https havolalar");
  if (url.username || url.password) throw new SafeFetchError("Havolada login/parol bo'lmasligi kerak");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw new SafeFetchError("Havola manziliga ulanib bo'lmadi", 502);
  if (addresses.some((a) => isPrivateIp(a.address))) throw new SafeFetchError("Ichki tarmoq manzillariga ruxsat yo'q", 403);
  return url;
}

/** Yo'naltirishlarni (redirect) har birini tekshirgan holda kuzatadi. */
export async function safeFetch(raw: string, timeoutMs = 60_000): Promise<Response> {
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const url = await assertPublicUrl(current);
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, url).toString();
      continue;
    }
    if (!res.ok) throw new SafeFetchError(`Faylni yuklab bo'lmadi (${res.status})`, 502);
    return res;
  }
  throw new SafeFetchError("Juda ko'p yo'naltirish", 502);
}
