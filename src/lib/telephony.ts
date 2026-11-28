import type { CallDirection, PhoneCall, Prisma } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { notifyUsers } from "@/lib/notify";
import { fetchHistory, getPbxConfig, type PbxConfig, type PbxHistoryItem } from "@/lib/onlinepbx";
import { markFirstContact } from "@/lib/lead-routing";

/**
 * IP-telefoniya hodisalari → `PhoneCall` jurnali.
 *
 * Manbalar ikkita: ATS webhook'lari (real vaqtda: kiruvchi qo‘ng‘iroq oynasi) va ATS tarixi
 * (har 10 daqiqada sinxronlanadi — webhook kelmay qolgan qo‘ng‘iroqlar ham yoziladi, yakuniy davomiylik shu yerdan).
 * Ikkalasi ham qo‘ng‘iroq `uuid`i bo‘yicha bitta qatorga yig‘iladi. Webhook tizim kontekstida keladi —
 * shuning uchun so‘rovlar `systemPrisma` bilan, markaz aniq ko‘rsatilib bajariladi.
 */

export type CallEventKind = "start" | "ringing" | "answered" | "missed" | "end" | "transfer";

export interface CallEvent {
  uuid: string;
  kind: CallEventKind;
  direction: CallDirection;
  caller: string;
  callee: string | null;
  date: Date;
  duration?: number;
  talkTime?: number;
  hangupCause?: string;
  /** Javob bergan ichki raqam (ATS tarixidan) */
  answeredBy?: string | null;
}

const isExtension = (v: string | null | undefined) => !!v && /^\d{2,5}$/.test(v);

/** Mijoz raqami: O‘zbekiston raqami → +998XXXXXXXXX, boshqalar — "+" va raqamlar. */
export function normalizeCallerPhone(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits || isExtension(digits)) return null;
  const local = digits.startsWith("998") ? digits.slice(3) : digits;
  if (local.length === 9) return `+998${local}`;
  return digits.length >= 7 ? `+${digits}` : null;
}

function toDate(v: unknown): Date {
  if (typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v))) {
    const n = Number(v);
    return new Date(n < 1e12 ? n * 1000 : n);
  }
  if (typeof v === "string") {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

const num = (v: unknown) => (v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? undefined : Math.round(Number(v)));
const str = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());

function eventKind(raw: string): CallEventKind | null {
  const e = raw.toLowerCase();
  if (e.includes("transfer")) return "transfer";
  if (e.includes("answer") || e.includes("conversation") || e.includes("dialog_start")) return "answered";
  if (e.includes("miss") || e.includes("lost")) return "missed";
  if (e.includes("end") || e.includes("finish") || e.includes("hangup") || e.includes("complete")) return "end";
  if (e.includes("user") || e.includes("ring") || e.includes("dial")) return "ringing";
  if (e.includes("start")) return "start";
  return null;
}

function directionOf(raw: string, caller: string, callee: string | null): CallDirection {
  const d = raw.toLowerCase();
  if (["inbound", "incoming", "in", "missed"].includes(d)) return "INBOUND";
  if (["outbound", "outgoing", "out"].includes(d)) return "OUTBOUND";
  if (["local", "internal"].includes(d)) return "INTERNAL";
  // Yo‘nalish berilmasa — raqamlardan: ichki → tashqi = chiquvchi
  if (isExtension(caller) && isExtension(callee)) return "INTERNAL";
  return isExtension(caller) ? "OUTBOUND" : "INBOUND";
}

/**
 * OnlinePBX webhook tanasi → hodisa. Maydonlar: event, direction, uuid, caller, callee, date,
 * call_duration, dialog_duration, hangup_cause. Hodisa nomlari ma'nosi bo‘yicha aniqlanadi
 * (call_start, call_user_start, call_answered, call_missed, call_end va h.k.).
 */
export function parseWebhook(body: Record<string, unknown>): CallEvent | null {
  const uuid = str(body.uuid ?? body.call_uuid);
  const kind = eventKind(str(body.event ?? body.type));
  if (!uuid || !kind) return null;
  const caller = str(body.caller ?? body.caller_id_number ?? body.from);
  const callee = str(body.callee ?? body.callee_to ?? body.destination_number ?? body.to) || null;
  return {
    uuid,
    kind,
    direction: directionOf(str(body.direction ?? body.accountcode), caller, callee),
    caller,
    callee,
    date: toDate(body.date ?? body.timestamp),
    duration: num(body.call_duration ?? body.duration),
    talkTime: num(body.dialog_duration ?? body.user_talk_time),
    hangupCause: str(body.hangup_cause) || undefined,
  };
}

/** ATS tarixidagi yozuv → yakuniy ("end") hodisa. */
export function historyToEvent(item: PbxHistoryItem): CallEvent | null {
  if (!item.uuid) return null;
  const caller = str(item.caller_id_number);
  const callee = str(item.destination_number) || null;
  const answered = item.events?.find((e) => e.type === "user" && e.answered_stamp);
  return {
    uuid: item.uuid,
    kind: "end",
    direction: directionOf(str(item.accountcode), caller, callee),
    caller,
    callee,
    date: toDate(item.end_stamp || item.start_stamp),
    duration: num(item.duration),
    talkTime: num(item.user_talk_time),
    hangupCause: item.hangup_cause || undefined,
    answeredBy: answered?.number != null ? String(answered.number) : null,
  };
}

/** Raqam bo‘yicha markazdagi lead / o‘quvchi (o‘zi yoki ota-onasi). */
async function matchContact(centerId: string, phone: string) {
  const [lead, studentUser, byParent] = await Promise.all([
    systemPrisma.lead.findFirst({ where: { centerId, phone }, orderBy: { createdAt: "desc" }, select: { id: true } }),
    systemPrisma.user.findFirst({ where: { centerId, phone, role: "STUDENT" }, select: { student: { select: { id: true } } } }),
    systemPrisma.student.findFirst({ where: { parentPhone: phone, user: { centerId } }, select: { id: true } }),
  ]);
  return { leadId: lead?.id ?? null, studentId: studentUser?.student?.id ?? byParent?.id ?? null };
}

async function userByExtension(centerId: string, ext: string | null | undefined) {
  if (!isExtension(ext)) return null;
  const u = await systemPrisma.user.findFirst({ where: { centerId, pbxExtension: ext!, isActive: true }, select: { id: true } });
  return u?.id ?? null;
}

const STATUS_RANK = { RINGING: 0, ANSWERED: 1, MISSED: 2, COMPLETED: 3 } as const;

// ATS bir qo‘ng‘iroq hodisalarini deyarli bir vaqtda yuboradi (start, user_start...) — bir raqam bo‘yicha
// hodisalar navbat bilan qayta ishlanadi, aks holda qator va lead ikki marta yaratilishi mumkin.
const queues = new Map<string, Promise<unknown>>();

async function serialized<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const run = prev.catch(() => undefined).then(fn);
  queues.set(key, run);
  try {
    return await run;
  } finally {
    if (queues.get(key) === run) queues.delete(key);
  }
}

const isUniqueViolation = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";

/** Hodisani jurnalga qo‘llaydi. Ichki (xodim↔xodim) qo‘ng‘iroqlar yozilmaydi. */
export async function applyCallEvent(centerId: string, ev: CallEvent): Promise<PhoneCall | null> {
  if (ev.direction === "INTERNAL") return null;
  const clientPhone = normalizeCallerPhone(ev.direction === "INBOUND" ? ev.caller : ev.callee);
  if (!clientPhone) return null;
  return serialized(`${centerId}:${clientPhone}`, async () => {
    try {
      return await applyCallEventNow(centerId, ev);
    } catch (e) {
      // Bir nechta server nusxasi bir vaqtda yaratmoqchi bo‘lsa — qator allaqachon bor, yangilash sifatida qayta
      if (isUniqueViolation(e)) return applyCallEventNow(centerId, ev);
      throw e;
    }
  });
}

async function applyCallEventNow(centerId: string, ev: CallEvent): Promise<PhoneCall | null> {
  const clientRaw = ev.direction === "INBOUND" ? ev.caller : ev.callee;
  const extRaw = ev.direction === "INBOUND" ? (ev.answeredBy ?? ev.callee) : ev.caller;
  const clientPhone = normalizeCallerPhone(clientRaw);
  if (!clientPhone) return null;
  const extension = isExtension(extRaw) ? extRaw! : null;

  const key = { centerId_uuid: { centerId, uuid: ev.uuid } };
  const existing = await systemPrisma.phoneCall.findUnique({ where: key });

  const data: Prisma.PhoneCallUncheckedUpdateInput = {};
  if (extension && (!existing?.extension || ev.kind === "answered" || ev.answeredBy)) {
    data.extension = extension;
    data.userId = await userByExtension(centerId, extension);
  }
  let status = existing?.status ?? "RINGING";
  if (ev.kind === "answered") {
    data.answeredAt = existing?.answeredAt ?? ev.date;
    status = "ANSWERED";
  } else if (ev.kind === "missed") {
    if (STATUS_RANK[status] < STATUS_RANK.MISSED) status = "MISSED";
    data.endedAt = existing?.endedAt ?? ev.date;
  } else if (ev.kind === "end") {
    data.endedAt = ev.date;
    if (ev.duration !== undefined) data.duration = ev.duration;
    if (ev.talkTime !== undefined) data.talkTime = ev.talkTime;
    if (ev.hangupCause) data.hangupCause = ev.hangupCause;
    const talked = (ev.talkTime ?? 0) > 0 || !!existing?.answeredAt || !!ev.answeredBy;
    status = talked ? "COMPLETED" : "MISSED";
  }
  data.status = status;

  let call: PhoneCall;
  if (existing) {
    call = await systemPrisma.phoneCall.update({ where: key, data });
  } else {
    const { leadId: matchedLead, studentId } = await matchContact(centerId, clientPhone);
    let leadId = matchedLead;
    // Notanish raqamdan kiruvchi qo‘ng‘iroq — yangi lead (operatorlar ro‘yxatida darhol ko‘rinadi)
    if (!leadId && !studentId && ev.direction === "INBOUND") {
      const lead = await systemPrisma.lead.create({
        data: { centerId, name: "Kiruvchi qo‘ng‘iroq", phone: clientPhone, source: "PHONE", status: "NEW", note: "Telefon orqali avtomatik yaratildi" },
      });
      leadId = lead.id;
    }
    const startedAt =
      ev.kind === "end" && ev.duration !== undefined ? new Date(ev.date.getTime() - ev.duration * 1000) : ev.date;
    call = await systemPrisma.phoneCall.create({
      data: {
        ...(data as Prisma.PhoneCallUncheckedCreateInput),
        centerId,
        uuid: ev.uuid,
        direction: ev.direction,
        clientPhone,
        leadId,
        studentId,
        startedAt,
      },
    });
  }

  if (call.endedAt && (!existing || !existing.endedAt || existing.status !== call.status)) await afterCallEnded(call, !existing?.endedAt);
  // Chiquvchi qo‘ng‘iroq yoki javob berilgan kiruvchi — lid bilan bog‘lanildi (javob vaqti to‘xtaydi)
  if (call.leadId && (call.direction === "OUTBOUND" || call.answeredAt)) await markFirstContact(call.leadId).catch(() => 0);
  return call;
}

const mmss = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "0:00");

/** Qo‘ng‘iroq tugagach: lead tarixiga yozuv, javobsiz kiruvchi — "qayta aloqa" vazifasi. */
async function afterCallEnded(call: PhoneCall, firstTime: boolean) {
  const lead = call.leadId
    ? await systemPrisma.lead.findUnique({ where: { id: call.leadId }, select: { id: true, name: true, operatorId: true, operator: { select: { userId: true } } } })
    : null;

  if (firstTime && lead) {
    const actor = call.userId ?? lead.operator?.userId ?? null;
    if (actor) {
      const description =
        call.status === "COMPLETED"
          ? `${call.direction === "INBOUND" ? "Kiruvchi" : "Chiquvchi"} qo‘ng‘iroq, suhbat ${mmss(call.talkTime)}`
          : call.direction === "INBOUND"
            ? "Javob berilmagan kiruvchi qo‘ng‘iroq"
            : "Mijoz javob bermadi";
      await systemPrisma.leadActivity.create({ data: { leadId: lead.id, userId: actor, action: "CALL", description } });
    }
  }

  if (call.status !== "MISSED" || call.direction !== "INBOUND" || call.callbackCreated) return;
  // Shu raqamga keyin javob berilgan bo‘lsa — vazifa kerak emas
  const later = await systemPrisma.phoneCall.findFirst({
    where: { centerId: call.centerId, clientPhone: call.clientPhone, status: "COMPLETED", startedAt: { gt: call.startedAt } },
    select: { id: true },
  });
  if (later) return;

  const centerId = call.centerId!;
  if (lead) {
    const operatorId =
      lead.operatorId ??
      (await systemPrisma.callCenterOperator.findFirst({ where: { user: { centerId, isActive: true } }, select: { id: true } }))?.id;
    if (operatorId) {
      await systemPrisma.callback.create({
        data: { leadId: lead.id, operatorId, scheduledAt: new Date(), note: `Javob berilmagan qo‘ng‘iroq: ${call.clientPhone}` },
      });
    }
  }
  // Operatorlarga bildirishnoma (o‘quvchi/ota-ona qo‘ng‘iroqlari ham)
  const staff = await systemPrisma.user.findMany({
    where: { centerId, isActive: true, role: { in: ["CALL_CENTER"] } },
    select: { id: true },
  });
  await systemPrisma.phoneCall.update({ where: { id: call.id }, data: { callbackCreated: true } });
  if (staff.length) {
    await notifyUsers(
      staff.map((s) => s.id),
      { type: "CALLBACK", title: "Javob berilmagan qo‘ng‘iroq", body: `${lead?.name ?? "Mijoz"} · ${call.clientPhone}`, data: { phone: call.clientPhone } }
    ).catch(() => 0);
  }
}

/**
 * ATS tarixini sinxronlash: oxirgi sinxrondan (10 daqiqa zaxira bilan), birinchi marta — oxirgi 24 soat.
 * Webhook kelmay qolgan qo‘ng‘iroqlar va aniq davomiylik shu yerdan olinadi.
 */
export async function syncCenterHistory(cfg: PbxConfig, now = new Date()) {
  const settings = await systemPrisma.centerSettings.findUnique({ where: { centerId: cfg.centerId }, select: { pbxLastSyncAt: true } });
  const from = settings?.pbxLastSyncAt ? settings.pbxLastSyncAt.getTime() - 10 * 60_000 : now.getTime() - 86_400_000;
  const items = await fetchHistory(cfg, {
    start_stamp_from: Math.floor(Math.max(from, now.getTime() - 6 * 86_400_000) / 1000),
    start_stamp_to: Math.floor(now.getTime() / 1000),
  });
  let applied = 0;
  for (const item of items) {
    const ev = historyToEvent(item);
    if (ev && (await applyCallEvent(cfg.centerId, ev))) applied++;
  }
  await systemPrisma.centerSettings.update({ where: { centerId: cfg.centerId }, data: { pbxLastSyncAt: now } });
  return applied;
}

let lastSync = 0;

/** Barcha ulangan markazlar (eslatmalar tsiklidan, 10 daqiqada bir marta). */
export async function syncAllTelephony(now = new Date()) {
  if (now.getTime() - lastSync < 10 * 60_000) return 0;
  lastSync = now.getTime();
  const centers = await systemPrisma.centerSettings.findMany({
    where: { pbxDomain: { not: null }, pbxApiKey: { not: null } },
    select: { centerId: true },
  });
  let total = 0;
  for (const { centerId } of centers) {
    if (!centerId) continue;
    try {
      const cfg = await getPbxConfig(centerId);
      if (cfg) total += await syncCenterHistory(cfg, now);
    } catch (e) {
      console.error(`Telefoniya sinxronida xato (${centerId}):`, e instanceof Error ? e.message : e);
    }
  }
  return total;
}
