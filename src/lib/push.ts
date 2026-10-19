import { SignJWT, importPKCS8 } from "jose";
import { prisma } from "@/lib/db";

/**
 * Firebase Cloud Messaging (HTTP v1) orqali push yuborish.
 * Sozlash (.env): FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
 * (Firebase Console → Project settings → Service accounts → Generate new private key).
 * Sozlanmagan bo'lsa, push jimgina o'tkazib yuboriladi.
 */
function getConfig() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) return null;
  return { projectId, clientEmail, privateKey };
}

export function isPushConfigured() {
  return getConfig() !== null;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(cfg: NonNullable<ReturnType<typeof getConfig>>) {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;

  const key = await importPKCS8(cfg.privateKey, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(cfg.clientEmail)
    .setSubject(cfg.clientEmail)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) throw new Error(`FCM OAuth xatosi: ${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

/** Foydalanuvchilarning barcha qurilmalariga push. Yuborilgan qurilmalar sonini qaytaradi. */
export async function sendPushToUsers(userIds: string[], payload: PushPayload): Promise<number> {
  const cfg = getConfig();
  if (!cfg || userIds.length === 0) return 0;

  const devices = await prisma.deviceToken.findMany({
    where: { userId: { in: userIds } },
    select: { id: true, token: true },
  });
  if (devices.length === 0) return 0;

  const accessToken = await getAccessToken(cfg);
  const url = `https://fcm.googleapis.com/v1/projects/${cfg.projectId}/messages:send`;
  const stale: string[] = [];
  let sent = 0;

  await Promise.all(
    devices.map(async (d) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            token: d.token,
            notification: { title: payload.title, body: payload.body.slice(0, 240) },
            data: payload.data ?? {},
            android: { priority: "high", notification: { sound: "default" } },
            apns: { payload: { aps: { sound: "default" } } },
          },
        }),
      }).catch(() => null);

      if (res?.ok) {
        sent++;
      } else if (res && (res.status === 404 || res.status === 400)) {
        // UNREGISTERED / noto'g'ri token — bazadan tozalaymiz
        const text = await res.text();
        if (/UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT/.test(text)) stale.push(d.id);
      }
    })
  );

  if (stale.length) await prisma.deviceToken.deleteMany({ where: { id: { in: stale } } });
  return sent;
}
