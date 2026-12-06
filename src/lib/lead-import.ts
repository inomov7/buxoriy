import ExcelJS from "exceljs";
import type { LeadSource, LeadStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/lead-intake";
import { normHeader, readTable } from "@/lib/student-import";

/**
 * Lidlarni Excel (.xlsx) yoki CSV'dan import qilish — eski baza (Excel, AmoCRM, Bitrix eksporti) bir bosishda.
 * Ustunlar sarlavha bo‘yicha topiladi: Ism, Telefon, Manba, Holat, Kurs, Izoh, Sana, Instagram.
 * Takroriy raqamlar (shu markazda bor yoki faylda ikki marta) — o‘tkazib yuboriladi yoki mavjud lidga izoh qo‘shiladi.
 * Import qilingan lidlarga avtomatik SMS yuborilmaydi va operatorga biriktirilmaydi (eski baza).
 */

export const MAX_LEAD_IMPORT = 5000;

export interface LeadImportRow {
  line: number;
  name: string;
  phone: string | null;
  source: LeadSource;
  status: LeadStatus;
  course: string;
  courseId: string | null;
  note: string;
  instagram: string;
  createdAt: string | null;
  errors: string[];
  duplicate: "db" | "file" | null;
}

const HEADERS = {
  name: ["ism", "ismi", "fish", "fio", "ism familiya", "mijoz", "name", "full name", "fullname", "имя", "фио", "клиент"],
  phone: ["telefon", "tel", "telefon raqami", "raqam", "phone", "phone number", "телефон", "номер"],
  source: ["manba", "source", "kanal", "источник", "канал"],
  status: ["holat", "status", "bosqich", "статус", "этап"],
  course: ["kurs", "yonalish", "course", "курс", "направление"],
  note: ["izoh", "note", "comment", "kommentariya", "примечание", "комментарий"],
  date: ["sana", "date", "yaratilgan", "дата", "created"],
  instagram: ["instagram", "insta", "инстаграм"],
} as const;
type Col = keyof typeof HEADERS;

function mapHeaders(header: string[]) {
  const map: Partial<Record<Col, number>> = {};
  header.forEach((h, i) => {
    const n = normHeader(h);
    // instagram "manba"dan oldin tekshiriladi ("Instagram" ustuni manba emas)
    for (const key of ["instagram", "phone", "name", "source", "status", "course", "note", "date"] as const) {
      if (map[key] !== undefined) continue;
      if (HEADERS[key].some((a) => n === a || (a.length > 3 && n.includes(a)))) {
        map[key] = i;
        return;
      }
    }
  });
  return map;
}

export function parseSource(raw: string, fallback: LeadSource): LeadSource {
  const t = raw.toLowerCase();
  if (!t) return fallback;
  if (/insta|^ig$|инст/.test(t)) return "INSTAGRAM";
  if (/facebook|^fb$|фейсбук|messenger/.test(t)) return "FACEBOOK";
  if (/tik ?tok|тикток/.test(t)) return "TIKTOK";
  if (/telegram|^tg$|телеграм/.test(t)) return "TELEGRAM";
  if (/telefon|phone|qo.?ng.?iroq|звон|call/.test(t)) return "PHONE";
  if (/sayt|site|web|сайт|landing/.test(t)) return "WEBSITE";
  if (/tavsiya|referr|do.?st|рекоменд|друг/.test(t)) return "REFERRAL";
  if (/reklama|banner|реклам|ads?$/.test(t)) return "ADVERTISEMENT";
  return "OTHER";
}

const STATUS_WORDS: [RegExp, LeadStatus][] = [
  [/o.?ylab|думает|thinking/, "THINKING"],
  [/javob berma|не отвеч|no.?answer|недозвон/, "NO_ANSWER"],
  [/qayta qo.?ng|перезвон|callback/, "CALLBACK"],
  [/sinov.*kel|пробн.*приш|trial.?attend/, "TRIAL_ATTENDED"],
  [/sinov|пробн|trial/, "TRIAL_LESSON"],
  [/rad|отказ|reject|lost|yo.?qot/, "REJECTED"],
  [/qisman/, "PARTIAL_PAYMENT"],
  [/to.?lov kut|ожида.*оплат/, "PAYMENT_PENDING"],
  [/to.?la(di|gan)|оплат|paid/, "PAID"],
  [/ro.?yxat|registered|записан/, "REGISTERED"],
  [/jarayon|в работе|progress/, "IN_PROGRESS"],
  [/birinchi|first/, "FIRST_CALL"],
];

export function parseStatus(raw: string): LeadStatus {
  const t = raw.trim();
  if (!t) return "NEW";
  const up = t.toUpperCase().replace(/\s+/g, "_");
  const ALL: LeadStatus[] = ["UNREVIEWED", "NEW", "FIRST_CALL", "NO_ANSWER", "CALLBACK", "IN_PROGRESS", "THINKING", "TRIAL_LESSON", "TRIAL_ATTENDED", "PAYMENT_PENDING", "PARTIAL_PAYMENT", "PAID", "REGISTERED", "REJECTED"];
  if ((ALL as string[]).includes(up)) return up as LeadStatus;
  const low = t.toLowerCase();
  return STATUS_WORDS.find(([re]) => re.test(low))?.[1] ?? "NEW";
}

/** 2024-05-01 / 01.05.2024 / 01/05/2024 → Date (Toshkent yarim tuni). */
function parseDate(raw: string): Date | null {
  const t = raw.trim();
  let y: number, m: number, d: number;
  let mt = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (mt) [y, m, d] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  else if ((mt = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/))) [d, m, y] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  else return null;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T12:00:00+05:00`);
  return Number.isNaN(date.getTime()) || date.getTime() > Date.now() + 86_400_000 ? null : date;
}

const fold = (s: string) => s.toLowerCase().replace(/[‘’`ʼ']/g, "").replace(/\s+/g, " ").trim();

export async function parseLeadFile(file: File, defaultSource: LeadSource): Promise<{ rows: LeadImportRow[] } | { error: string }> {
  const read = await readTable(file, MAX_LEAD_IMPORT);
  if ("error" in read) return read;
  const { table } = read;
  const map = mapHeaders(table[0]);
  if (map.phone === undefined) return { error: "Sarlavhada kamida «Telefon» ustuni bo‘lishi kerak (yana: Ism, Manba, Holat, Kurs, Izoh, Sana)" };
  const get = (r: string[], k: Col) => (map[k] !== undefined ? (r[map[k]!] ?? "").trim() : "");

  const courses = await prisma.course.findMany({ select: { id: true, name: true } });
  const findCourse = (name: string) => {
    const n = fold(name);
    if (!n) return null;
    return courses.find((c) => fold(c.name) === n) ?? courses.find((c) => fold(c.name).includes(n) || n.includes(fold(c.name))) ?? null;
  };

  const seen = new Set<string>();
  const rows: LeadImportRow[] = table.slice(1).map((r, i) => {
    const rawPhone = get(r, "phone");
    const phone = rawPhone ? normalizePhone(rawPhone) : "";
    const valid = phone.replace(/\D/g, "").length >= 11;
    const course = get(r, "course");
    const c = findCourse(course);
    const date = get(r, "date");
    const created = date ? parseDate(date) : null;
    const errors: string[] = [];
    if (!valid) errors.push(rawPhone ? "Telefon noto‘g‘ri" : "Telefon yo‘q");
    if (date && !created) errors.push("Sana noto‘g‘ri");
    let duplicate: LeadImportRow["duplicate"] = null;
    if (valid && seen.has(phone)) duplicate = "file";
    if (valid) seen.add(phone);
    return {
      line: i + 2,
      name: (get(r, "name") || "Import lid").slice(0, 80),
      phone: valid ? phone : null,
      source: parseSource(get(r, "source"), defaultSource),
      status: parseStatus(get(r, "status")),
      course: course.slice(0, 80),
      courseId: c?.id ?? null,
      note: get(r, "note").slice(0, 1000),
      instagram: get(r, "instagram").replace(/^@/, "").slice(0, 60),
      createdAt: created?.toISOString() ?? null,
      errors,
      duplicate,
    };
  });

  // Shu markazda allaqachon bor raqamlar
  const phones = rows.map((r) => r.phone).filter((p): p is string => !!p);
  for (let i = 0; i < phones.length; i += 1000) {
    const found = await prisma.lead.findMany({ where: { phone: { in: phones.slice(i, i + 1000) } }, select: { phone: true }, distinct: ["phone"] });
    const set = new Set(found.map((f) => f.phone));
    for (const r of rows) if (r.phone && set.has(r.phone) && !r.duplicate) r.duplicate = "db";
  }
  return { rows };
}

/** Bazaga yozish. duplicates: "skip" — takrorlar o‘tkazib yuboriladi, "note" — mavjud lidga izoh qo‘shiladi. */
export async function importLeads(rows: LeadImportRow[], duplicates: "skip" | "note") {
  const ok = rows.filter((r) => !r.errors.length && r.phone);
  const fresh = ok.filter((r) => !r.duplicate);
  const now = new Date();
  for (let i = 0; i < fresh.length; i += 500) {
    await prisma.lead.createMany({
      data: fresh.slice(i, i + 500).map((r) => {
        const created = r.createdAt ? new Date(r.createdAt) : now;
        return {
          name: r.name,
          phone: r.phone!,
          source: r.source,
          status: r.status,
          courseId: r.courseId,
          instagram: r.instagram || null,
          note: ["📥 Import", r.course && !r.courseId ? `Kurs: ${r.course}` : null, r.note || null].filter(Boolean).join("\n").slice(0, 4000),
          createdAt: created,
          statusChangedAt: created,
        };
      }),
    });
  }
  let noted = 0;
  if (duplicates === "note") {
    for (const r of ok.filter((x) => x.duplicate === "db" && x.note)) {
      const lead = await prisma.lead.findFirst({ where: { phone: r.phone! }, orderBy: { createdAt: "desc" }, select: { id: true, note: true } });
      if (!lead) continue;
      await prisma.lead.update({ where: { id: lead.id }, data: { note: [lead.note, `📥 Import: ${r.note}`].filter(Boolean).join("\n").slice(-4000) } });
      noted++;
    }
  }
  return { created: fresh.length, duplicates: ok.length - fresh.length, noted, invalid: rows.length - ok.length };
}

export async function leadImportTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Lidlar");
  ws.columns = [
    { header: "Ism", key: "name", width: 22 },
    { header: "Telefon", key: "phone", width: 18 },
    { header: "Manba", key: "source", width: 14 },
    { header: "Holat", key: "status", width: 16 },
    { header: "Kurs", key: "course", width: 22 },
    { header: "Izoh", key: "note", width: 30 },
    { header: "Sana", key: "date", width: 12 },
    { header: "Instagram", key: "ig", width: 16 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRow({ name: "Dilnoza Karimova", phone: "+998901112233", source: "Instagram", status: "O‘ylab ko‘radi", course: "Ingliz tili", note: "Kechki guruh so‘radi", date: "2025-09-15", ig: "dilnoza_k" });
  ws.addRow({ name: "Jasur", phone: "93 555 44 33", source: "Telefon", status: "Yangi", course: "", note: "", date: "", ig: "" });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
