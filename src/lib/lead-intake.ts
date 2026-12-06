import type { LeadSource, Prisma } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { telegramToUsers } from "@/lib/telegram";
import { queueConversion } from "@/lib/meta-conversions";
import { afterNewLead } from "@/lib/lead-routing";

/**
 * Tashqi manbadan kelgan lidni qabul qilish (Instagram/Facebook Lead Ads, Zapier/Make/sayt webhook'i).
 * - externalId bo‘yicha takrorlanmaydi (bir xil lid ikki marta kelsa ham bitta yozuv).
 * - Shu raqamdan 7 kun ichida ochiq lid bo‘lsa — yangisi yaratilmaydi, eskisiga "qayta ariza" yoziladi.
 * - Formadagi javoblardan kurs topiladi, operatorlarga bildirishnoma ketadi.
 */
export interface IncomingLead {
  centerId: string;
  channel: "meta" | "webhook" | "website" | "direct" | "tiktok" | "api";
  /** Admin yaratgan lid API manzili (LeadApiKey) — hisobot va statistika uchun */
  apiKeyId?: string | null;
  /** Kurs aniq berilgan (API sozlamasidan) — javoblardan taxmin qilinmaydi */
  courseId?: string | null;
  platform?: string | null;
  externalId?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  answers?: { key: string; value: string }[];
  courseHint?: string | null;
  note?: string | null;
  source?: LeadSource | null;
  pageId?: string | null;
  pageName?: string | null;
  formId?: string | null;
  formName?: string | null;
  campaignId?: string | null;
  campaignName?: string | null;
  adsetId?: string | null;
  adsetName?: string | null;
  adId?: string | null;
  adName?: string | null;
  submittedAt?: Date | null;
  utm?: { source?: string | null; medium?: string | null; campaign?: string | null; content?: string | null; term?: string | null } | null;
}

export interface IntakeResult {
  leadId: string;
  status: "created" | "exists" | "duplicate";
}

const DUPLICATE_WINDOW_MS = 7 * 86_400_000;
const clip = (v: string | null | undefined, n: number) => (v ? v.trim().slice(0, n) || null : null);

/** Telefon: +998XXXXXXXXX (O‘zbekiston) yoki xalqaro + raqamlar; raqam bo‘lmasa bo‘sh qator. */
export function normalizePhone(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 9) return `+998${digits}`;
  if (digits.length === 12 && digits.startsWith("998")) return `+${digits}`;
  return `+${digits}`.slice(0, 20);
}

/** Meta forma kalitlari: full_name, phone_number, "qaysi_kurs?" → o‘qiladigan sarlavha. */
export function humanizeKey(key: string) {
  const known: Record<string, string> = {
    full_name: "Ism familiya",
    first_name: "Ism",
    last_name: "Familiya",
    phone_number: "Telefon",
    email: "Email",
    city: "Shahar",
    date_of_birth: "Tug‘ilgan sana",
    job_title: "Kasbi",
  };
  return known[key] ?? key.replace(/[_?]+/g, " ").replace(/\s+/g, " ").trim();
}

const NAME_KEYS = ["full_name", "fullname", "name", "fio", "ism", "ism_familiya"];
const PHONE_KEYS = ["phone_number", "phone", "telefon", "tel", "mobile", "raqam"];

export function pickFromAnswers(answers: { key: string; value: string }[]) {
  const get = (keys: string[]) => answers.find((a) => keys.includes(a.key.toLowerCase()))?.value;
  const first = get(["first_name"]);
  const last = get(["last_name"]);
  return {
    name: get(NAME_KEYS) ?? ([first, last].filter(Boolean).join(" ") || undefined),
    phone: get(PHONE_KEYS) ?? answers.find((a) => /phone|telefon|raqam/i.test(a.key))?.value,
    email: get(["email", "e-mail", "pochta"]),
  };
}

const SOURCE_BY_PLATFORM: Record<string, LeadSource> = {
  instagram: "INSTAGRAM",
  facebook: "FACEBOOK",
  messenger: "FACEBOOK",
  telegram: "TELEGRAM",
  tiktok: "TIKTOK",
  website: "WEBSITE",
  sayt: "WEBSITE",
};

export function sourceFor(platform: string | null | undefined, channel: IncomingLead["channel"]): LeadSource {
  const p = (platform ?? "").toLowerCase();
  for (const [k, v] of Object.entries(SOURCE_BY_PLATFORM)) if (p.includes(k)) return v;
  if (p.includes("ig")) return "INSTAGRAM";
  if (p.includes("fb")) return "FACEBOOK";
  if (channel === "tiktok") return "TIKTOK";
  return channel === "meta" ? "ADVERTISEMENT" : "WEBSITE";
}

/**
 * Formadagi javob yoki "course" maydoni bo‘yicha markaz kursini topish.
 * Ustuvorlik: to‘liq nom mosligi → nom matn ichida → matn nom ichida → eng ko‘p mos so‘z.
 * Umumiy so‘zlar ("tili", "kursi") hisobga olinmaydi; teng ochkoda kurs tanlanmaydi (taxmin qilinmaydi).
 */
const GENERIC_WORDS = new Set(["tili", "kursi", "kurs", "guruh", "guruhi", "darsi", "boshlang", "uchun"]);
const norm = (t: string) => t.toLowerCase().replace(/[‘’`ʼ']/g, "").replace(/\s+/g, " ").trim();

async function matchCourse(centerId: string, texts: string[]): Promise<string | null> {
  const hay = texts.map(norm).filter((t) => t.length >= 2);
  if (!hay.length) return null;
  const courses = await systemPrisma.course.findMany({ where: { centerId, isActive: true }, select: { id: true, name: true } });
  let best: { id: string; score: number } | null = null;
  let tie = false;
  for (const c of courses) {
    const name = norm(c.name);
    const words = name.split(/[\s\-–—()/,.]+/).filter((w) => w.length >= 2 && !GENERIC_WORDS.has(w));
    let score = 0;
    for (const t of hay) {
      if (t === name) score = Math.max(score, 1000);
      else if (t.includes(name)) score = Math.max(score, 500 + name.length);
      else if (name.includes(t) && t.length >= 4) score = Math.max(score, 300 + t.length);
      else {
        const hits = words.filter((w) => (w.length >= 3 ? t.includes(w) : t.split(/[\s\-–—()/,.]+/).includes(w))).length;
        if (hits) score = Math.max(score, hits * 10);
      }
    }
    if (!score) continue;
    if (!best || score > best.score) {
      best = { id: c.id, score };
      tie = false;
    } else if (score === best.score) tie = true;
  }
  return best && !tie ? best.id : null;
}

function platformLabel(platform: string | null | undefined, channel: IncomingLead["channel"]) {
  const p = (platform ?? "").toLowerCase();
  if (p.includes("instagram") || p === "ig") return channel === "direct" ? "Instagram Direct" : "Instagram";
  if (p.includes("facebook") || p === "fb" || p.includes("messenger")) return channel === "direct" ? "Messenger" : "Facebook";
  if (p.includes("tiktok") || channel === "tiktok") return "TikTok";
  return channel === "meta" ? "Meta reklama" : channel === "website" ? "Sayt" : channel === "api" ? "API" : "Webhook";
}

export async function ingestLead(input: IncomingLead): Promise<IntakeResult> {
  const { centerId } = input;
  const externalId = clip(input.externalId, 120);

  if (externalId) {
    const known = await systemPrisma.leadAdInfo.findUnique({ where: { centerId_externalId: { centerId, externalId } }, select: { leadId: true } });
    if (known) return { leadId: known.leadId, status: "exists" };
  }

  const answers = (input.answers ?? []).filter((a) => a.key && a.value).slice(0, 40).map((a) => ({ key: a.key.slice(0, 120), value: a.value.slice(0, 500) }));
  const picked = pickFromAnswers(answers);
  const phone = normalizePhone(input.phone ?? picked.phone);
  const label = platformLabel(input.platform, input.channel);
  const name = clip(input.name ?? picked.name, 80) ?? `${label} lid`;
  // UTM: utm_source platformani, utm_campaign kampaniyani bildiradi (sayt/landing lidlari)
  const utm = input.utm ?? null;
  const platform = input.platform ?? utm?.source ?? null;
  const campaignName = input.campaignName ?? utm?.campaign ?? null;
  const source = input.source ?? sourceFor(platform, input.channel);
  const where = [campaignName, input.adName ?? utm?.content, input.formName].map((v) => clip(v, 80)).filter(Boolean).join(" · ");

  // Takroriy ariza: shu raqamdan yaqinda ochiq lid bor — yangisini yaratmaymiz, eskisiga yozib qo‘yamiz
  if (phone) {
    const recent = await systemPrisma.lead.findFirst({
      where: {
        centerId,
        phone,
        createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
        status: { notIn: ["REGISTERED", "PAID", "REJECTED"] },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, note: true },
    });
    if (recent) {
      const marker = externalId ? `#${externalId}` : null;
      if (!marker || !(recent.note ?? "").includes(marker)) {
        const line = `🔁 Qayta ariza (${label}${where ? `: ${where}` : ""}) ${new Date().toLocaleString("ru-RU", { timeZone: "Asia/Tashkent" })}${marker ? ` ${marker}` : ""}`;
        await systemPrisma.lead.update({ where: { id: recent.id }, data: { note: [recent.note, line].filter(Boolean).join("\n").slice(-4000) } });
      }
      return { leadId: recent.id, status: "duplicate" };
    }
  }

  // API sozlamasida kurs berilgan bo‘lsa — o‘sha (shu markazniki ekanini tekshirib), aks holda javoblardan topiladi
  const fixedCourse = input.courseId ? await systemPrisma.course.findFirst({ where: { id: input.courseId, centerId }, select: { id: true } }) : null;
  const courseId = fixedCourse?.id ?? (await matchCourse(centerId, [input.courseHint ?? "", ...answers.map((a) => a.value)].filter(Boolean)));
  const noteLines = [
    `${label} orqali ariza${where ? ` — ${where}` : ""}`,
    ...answers
      .filter((a) => !NAME_KEYS.includes(a.key.toLowerCase()) && !PHONE_KEYS.includes(a.key.toLowerCase()) && !["first_name", "last_name"].includes(a.key.toLowerCase()))
      .map((a) => `${humanizeKey(a.key)}: ${a.value}`),
    input.email ?? picked.email ? `Email: ${input.email ?? picked.email}` : null,
    clip(input.note, 1000),
    phone ? null : "⚠️ Formada telefon raqami yo‘q",
  ].filter(Boolean);

  let leadId: string;
  try {
    leadId = await systemPrisma.$transaction(async (tx) => {
      const lead = await tx.lead.create({
        data: { centerId, name, phone, source, status: "NEW", courseId, note: noteLines.join("\n").slice(0, 4000) },
        select: { id: true },
      });
      await tx.leadAdInfo.create({
        data: {
          leadId: lead.id,
          centerId,
          channel: input.channel,
          platform: clip(platform, 30),
          externalId,
          pageId: clip(input.pageId, 64),
          pageName: clip(input.pageName, 200),
          formId: clip(input.formId, 64),
          formName: clip(input.formName, 200),
          campaignId: clip(input.campaignId, 64),
          campaignName: clip(campaignName, 200),
          adsetId: clip(input.adsetId, 64),
          adsetName: clip(input.adsetName, 200),
          adId: clip(input.adId, 64),
          adName: clip(input.adName, 200),
          answers: answers.length ? (answers as unknown as Prisma.InputJsonValue) : undefined,
          submittedAt: input.submittedAt ?? null,
          utmSource: clip(utm?.source, 100),
          utmMedium: clip(utm?.medium, 100),
          utmCampaign: clip(utm?.campaign, 200),
          utmContent: clip(utm?.content, 200),
          utmTerm: clip(utm?.term, 200),
          apiKeyId: input.apiKeyId ?? null,
        },
      });
      return lead.id;
    });
  } catch (e) {
    // Parallel kelgan bir xil lid (webhook + sinxron bir vaqtda) — ikkinchisi mavjudini qaytaradi
    if (externalId && (e as { code?: string }).code === "P2002") {
      const known = await systemPrisma.leadAdInfo.findUnique({ where: { centerId_externalId: { centerId, externalId } }, select: { leadId: true } });
      if (known) return { leadId: known.leadId, status: "exists" };
    }
    throw e;
  }

  // Meta'ga "Lead" bosqichi (Conversions API yoqilgan va lid Meta formasidan bo‘lsa)
  void queueConversion(leadId, ["LEAD"], { at: input.submittedAt ?? new Date() }).catch(() => 0);
  // Operatorga avtomatik biriktirish va mijozga birinchi SMS (sozlamada yoqilgan bo‘lsa)
  void afterNewLead(leadId).catch((e) => console.error("Lid biriktirish xatosi:", e));
  void notifyStaff(centerId, `Yangi lid · ${label}`, `${name}${phone ? ` · ${phone}` : ""}${where ? ` — ${where}` : ""}`, leadId).catch(() => 0);
  return { leadId, status: "created" };
}

async function notifyStaff(centerId: string, title: string, body: string, leadId: string) {
  const staff = await systemPrisma.user.findMany({
    where: { centerId, isActive: true, role: { in: ["OWNER", "CALL_CENTER"] } },
    select: { id: true },
  });
  const ids = staff.map((s) => s.id);
  await notifyUsers(ids, { type: "NEW_LEAD", title, body: body.slice(0, 240), data: { leadId } });
  await telegramToUsers(ids, `🆕 ${title}\n${body}`).catch(() => 0);
}
