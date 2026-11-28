import { systemPrisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { isSmsConfigured, sendSms } from "@/lib/sms";
import { telegramToUsers } from "@/lib/telegram";

/**
 * Yangi lid bilan ishlash tezligi: avtomatik operatorga biriktirish, javob vaqti nazorati (SLA)
 * va mijozga avtomatik birinchi SMS. Sozlamalar: Integratsiyalar → "Lidlarni qabul qilish qoidalari".
 */
const OPEN_STATUSES = ["UNREVIEWED", "NEW", "FIRST_CALL", "NO_ANSWER", "CALLBACK", "IN_PROGRESS", "THINKING"] as const;
const UNTOUCHED = ["UNREVIEWED", "NEW"] as const;
const MAX_REASSIGN = 3;

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();

/** Biriktirishda qatnashadigan operatorlar (faol CALL_CENTER; sozlamada tanlangan bo‘lsa — faqat ular). */
async function operatorPool(centerId: string, onlyIds: unknown) {
  const ids = Array.isArray(onlyIds) ? onlyIds.filter((x): x is string => typeof x === "string") : [];
  return systemPrisma.callCenterOperator.findMany({
    where: { user: { centerId, isActive: true, role: "CALL_CENTER" }, ...(ids.length ? { id: { in: ids } } : {}) },
    select: { id: true, userId: true, user: { select: { firstName: true, lastName: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/** Navbatdagi operator: round_robin — aylanma, least_loaded — ochiq lidi eng kam. */
async function pickOperator(centerId: string, mode: string, onlyIds: unknown, exclude?: string | null) {
  const pool = (await operatorPool(centerId, onlyIds)).filter((o) => o.id !== exclude);
  if (!pool.length) return null;
  if (mode === "least_loaded") {
    const loads = await systemPrisma.lead.groupBy({
      by: ["operatorId"],
      where: { centerId, operatorId: { in: pool.map((o) => o.id) }, status: { in: [...OPEN_STATUSES] } },
      _count: { _all: true },
    });
    const load = new Map(loads.map((l) => [l.operatorId, l._count._all]));
    return [...pool].sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0))[0];
  }
  // Aylanma: hisoblagich atomar oshiriladi — parallel lidlar bitta operatorga tushib qolmaydi
  const s = await systemPrisma.centerSettings.update({ where: { centerId }, data: { leadAssignCursor: { increment: 1 } }, select: { leadAssignCursor: true } });
  return pool[(s.leadAssignCursor - 1) % pool.length];
}

async function tellOperator(userId: string, lead: { id: string; name: string; phone: string }, minutes: number, prefix = "Sizga yangi lid") {
  const body = `${lead.name}${lead.phone ? ` · ${lead.phone}` : ""} — ${minutes} daqiqa ichida qo‘ng‘iroq qiling`;
  await notifyUsers([userId], { type: "NEW_LEAD", title: prefix, body, data: { leadId: lead.id } }).catch(() => 0);
  await telegramToUsers([userId], `📞 ${prefix}: ${body}`).catch(() => 0);
}

/** Yangi lid (reklama, sayt, Telegram, sinov darsi): biriktirish + avtomatik SMS. Xato asosiy jarayonni buzmaydi. */
export async function afterNewLead(leadId: string) {
  const lead = await systemPrisma.lead.findUnique({ where: { id: leadId }, select: { id: true, centerId: true, name: true, phone: true, operatorId: true } });
  if (!lead?.centerId) return;
  const s = await systemPrisma.centerSettings.findUnique({ where: { centerId: lead.centerId } });
  if (!s) return;

  if (s.leadAssignMode !== "off" && !lead.operatorId) {
    const op = await pickOperator(lead.centerId, s.leadAssignMode, s.leadAssignOperatorIds);
    if (op) {
      const r = await systemPrisma.lead.updateMany({ where: { id: lead.id, operatorId: null }, data: { operatorId: op.id, assignedAt: new Date() } });
      if (r.count) await tellOperator(op.userId, lead, s.leadSlaMinutes);
    }
  }

  if (s.leadAutoReply && s.leadAutoReplyText && lead.phone && isSmsConfigured()) {
    // Bir raqamga kuniga bir marta
    const key = `lead-reply:${lead.centerId}:${lead.phone}:${new Date().toISOString().slice(0, 10)}`;
    try {
      await systemPrisma.reminderLog.create({ data: { key } });
    } catch {
      return;
    }
    const text = s.leadAutoReplyText.replaceAll("{ism}", lead.name.split(" ")[0] || "").replaceAll("{markaz}", s.centerName).slice(0, 480);
    await sendSms(lead.phone, text, { purpose: "lead_auto_reply", centerId: lead.centerId }).catch(() => null);
  }
}

/** Operator lid bilan birinchi marta ishladi (holat/izoh/qo‘ng‘iroq) — javob vaqti shu yerda to‘xtaydi. */
export async function markFirstContact(leadId: string | null | undefined) {
  if (!leadId) return;
  await systemPrisma.lead.updateMany({ where: { id: leadId, firstContactAt: null }, data: { firstContactAt: new Date() } });
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};
/** Toshkent vaqti bo‘yicha kun ichidagi daqiqa. */
const tashkentMinutes = (d: Date) => {
  const [h, m] = d.toLocaleTimeString("en-GB", { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit", hour12: false }).split(":").map(Number);
  return h * 60 + m;
};

/** Ish vaqti hisobida o‘tgan daqiqalar: ish vaqtidan tashqari tushgan lid uchun hisob ish boshlanishidan boshlanadi. */
export function workMinutesSince(from: Date, now: Date, start: string, end: string) {
  const s = toMin(start);
  const e = toMin(end);
  const nowMin = tashkentMinutes(now);
  if (nowMin < s || nowMin >= e) return 0; // hozir ish vaqti emas — ogohlantirilmaydi
  const sameDay = from.toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" }) === now.toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
  const fromMin = tashkentMinutes(from);
  if (sameDay) return Math.max(0, nowMin - Math.max(fromMin, s));
  return nowMin - s; // kechagi lid — bugungi ish boshlanishidan
}

let lastSla = 0;

/** Cron (har daqiqada): javob berilmagan lidlar — ogohlantirish, keyin boshqa operatorga o‘tkazish. */
export async function checkLeadSla(now = new Date()) {
  if (now.getTime() - lastSla < 55_000) return 0;
  lastSla = now.getTime();
  const leads = await systemPrisma.lead.findMany({
    where: { assignedAt: { not: null }, firstContactAt: null, status: { in: [...UNTOUCHED] }, operatorId: { not: null }, createdAt: { gte: new Date(now.getTime() - 3 * 86_400_000) } },
    select: { id: true, centerId: true, name: true, phone: true, note: true, assignedAt: true, slaWarnedAt: true, reassignCount: true, operatorId: true, operator: { select: { userId: true, user: { select: { firstName: true, lastName: true } } } } },
    take: 500,
  });
  const settings = new Map<string, Awaited<ReturnType<typeof systemPrisma.centerSettings.findUnique>>>();
  let actions = 0;
  for (const l of leads) {
    if (!l.centerId || !l.assignedAt || !l.operator) continue;
    if (!settings.has(l.centerId)) settings.set(l.centerId, await systemPrisma.centerSettings.findUnique({ where: { centerId: l.centerId } }));
    const s = settings.get(l.centerId);
    if (!s) continue;
    const elapsed = workMinutesSince(l.assignedAt, now, s.leadWorkStart, s.leadWorkEnd);

    if (s.leadAssignMode !== "off" && elapsed >= s.leadReassignMinutes && l.reassignCount < MAX_REASSIGN) {
      const next = await pickOperator(l.centerId, s.leadAssignMode, s.leadAssignOperatorIds, l.operatorId);
      if (next) {
        const line = `↪ ${fullName(l.operator.user)} ${s.leadReassignMinutes} daqiqada bog‘lanmadi — ${fullName(next.user)} ga o‘tkazildi`;
        const r = await systemPrisma.lead.updateMany({
          where: { id: l.id, operatorId: l.operatorId, firstContactAt: null },
          data: { operatorId: next.id, assignedAt: now, slaWarnedAt: null, reassignCount: { increment: 1 }, note: [l.note, line].filter(Boolean).join("\n").slice(-4000) },
        });
        if (r.count) {
          await tellOperator(next.userId, l, s.leadSlaMinutes, "Sizga o‘tkazilgan lid");
          await notifyUsers([l.operator.userId], { type: "CALLBACK", title: "Lid boshqa operatorga o‘tdi", body: `${l.name}: ${s.leadReassignMinutes} daqiqada bog‘lanilmadi`, data: { leadId: l.id } }).catch(() => 0);
          actions++;
        }
        continue;
      }
    }

    if (elapsed >= s.leadSlaMinutes && !l.slaWarnedAt) {
      const r = await systemPrisma.lead.updateMany({ where: { id: l.id, slaWarnedAt: null }, data: { slaWarnedAt: now } });
      if (!r.count) continue;
      const owners = await systemPrisma.user.findMany({ where: { centerId: l.centerId, role: "OWNER", isActive: true }, select: { id: true } });
      const body = `${l.name}${l.phone ? ` · ${l.phone}` : ""}: ${elapsed} daqiqadan beri qo‘ng‘iroq qilinmadi (${fullName(l.operator.user)})`;
      await notifyUsers([l.operator.userId, ...owners.map((o) => o.id)], { type: "CALLBACK", title: "⏰ Lid kutmoqda", body, data: { leadId: l.id } }).catch(() => 0);
      await telegramToUsers([l.operator.userId], `⏰ ${body}`).catch(() => 0);
      actions++;
    }
  }
  return actions;
}
