import type { JWTPayload } from "@/lib/jwt";
import { createJoinRequest, JoinRequestError } from "@/lib/join-requests";
import ExcelJS from "exceljs";
import { randomInt } from "crypto";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { normalizeUzPhone, studentCapacityError } from "@/lib/creator";
import { ensureParentAccount } from "@/lib/parents";

/**
 * Excel (.xlsx) yoki CSV'dan o‘quvchilarni import qilish — boshqa tizimdan o‘tayotgan markaz uchun.
 * Ustunlar sarlavha bo‘yicha topiladi: Ism, Familiya (yoki F.I.Sh), Telefon, Ota-ona, Ota-ona telefoni, Guruh.
 */

export interface ImportRow {
  line: number;
  firstName: string;
  lastName: string;
  phone: string | null;
  parentName: string;
  parentPhone: string | null;
  groupName: string;
  errors: string[];
  /** Shu markazda bu raqam bilan o‘quvchi bor — yangisi yaratilmaydi, faqat guruh/ota-ona yangilanadi */
  exists?: boolean;
  groupFound?: boolean;
}

export const MAX_IMPORT_ROWS = 2000;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[ʻʼ‘’`'.\-_]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const HEADERS: Record<keyof Pick<ImportRow, "firstName" | "lastName" | "phone" | "parentName" | "parentPhone" | "groupName"> | "fullName", string[]> = {
  fullName: ["fish", "fio", "ism familiya", "toliq ism", "фио", "full name", "oquvchi"],
  firstName: ["ism", "ismi", "имя", "first name", "name"],
  lastName: ["familiya", "familiyasi", "фамилия", "last name", "surname"],
  phone: ["telefon", "tel", "telefon raqami", "raqam", "телефон", "phone"],
  parentName: ["otaona", "ota ona", "otaona ismi", "ota onasi", "родитель", "parent"],
  parentPhone: ["otaona telefoni", "ota ona telefoni", "otaona tel", "ota ona tel", "телефон родителя", "parent phone"],
  groupName: ["guruh", "guruhi", "группа", "group"],
};

function mapHeaders(header: string[]) {
  const map: Partial<Record<keyof typeof HEADERS, number>> = {};
  header.forEach((h, i) => {
    const n = norm(h);
    // Avval aniqroq (ota-ona telefoni) — keyin umumiy (telefon)
    for (const key of ["parentPhone", "parentName", "fullName", "firstName", "lastName", "phone", "groupName"] as const) {
      if (map[key] !== undefined) continue;
      if (HEADERS[key].some((alias) => n === alias || (alias.length > 3 && n.includes(alias)))) {
        map[key] = i;
        return;
      }
    }
  });
  return map;
}

function parseCsv(text: string): string[][] {
  const sep = (text.split("\n")[0].match(/;/g)?.length ?? 0) > (text.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const cellText = (v: ExcelJS.CellValue): string => {
  if (v == null) return "";
  if (typeof v === "object") {
    if ("text" in v && typeof v.text === "string") return v.text;
    if ("result" in v) return String(v.result ?? "");
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v);
};

/** Faylni o‘qib qatorlarga ajratadi (hali bazaga yozmaydi). */
export async function parseStudentFile(file: File): Promise<{ rows: ImportRow[] } | { error: string }> {
  const name = file.name.toLowerCase();
  let table: string[][];
  if (name.endsWith(".csv")) {
    table = parseCsv((await file.text()).replace(/^﻿/, ""));
  } else if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ExcelJS.Buffer);
    } catch {
      return { error: "Excel faylni o‘qib bo‘lmadi" };
    }
    const ws = wb.worksheets[0];
    if (!ws) return { error: "Faylda varaq yo‘q" };
    table = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const values = row.values as ExcelJS.CellValue[];
      table.push(values.slice(1).map(cellText));
    });
  } else {
    return { error: "Faqat .xlsx yoki .csv fayl qabul qilinadi (eski .xls — Excel’da .xlsx qilib saqlang)" };
  }
  if (table.length < 2) return { error: "Faylda sarlavha va kamida bitta qator bo‘lishi kerak" };
  if (table.length - 1 > MAX_IMPORT_ROWS) return { error: `Bir martada ${MAX_IMPORT_ROWS} tadan ko‘p qator yuklab bo‘lmaydi` };

  const map = mapHeaders(table[0]);
  if (map.phone === undefined || (map.firstName === undefined && map.fullName === undefined)) {
    return { error: "Sarlavhada kamida «Ism» (yoki «F.I.Sh») va «Telefon» ustunlari bo‘lishi kerak" };
  }
  const get = (r: string[], k: keyof typeof HEADERS) => (map[k] !== undefined ? (r[map[k]!] ?? "").trim() : "");

  const seen = new Set<string>();
  const rows: ImportRow[] = table.slice(1).map((r, i) => {
    let firstName = get(r, "firstName");
    let lastName = get(r, "lastName");
    if (!firstName && map.fullName !== undefined) {
      const parts = get(r, "fullName").split(/\s+/).filter(Boolean);
      // "Familiya Ism Otasining ismi" yoki "Ism Familiya" — ikki so‘zli bo‘lsa ism birinchi deb olinadi
      [firstName, lastName] = parts.length >= 3 ? [parts[1], parts[0]] : [parts[0] ?? "", parts.slice(1).join(" ")];
    }
    const phone = normalizeUzPhone(get(r, "phone"));
    const parentRaw = get(r, "parentPhone");
    const parentPhone = parentRaw ? normalizeUzPhone(parentRaw) : null;
    const errors: string[] = [];
    if (!firstName) errors.push("Ism yo‘q");
    if (!phone) errors.push("Telefon noto‘g‘ri");
    if (parentRaw && !parentPhone) errors.push("Ota-ona telefoni noto‘g‘ri");
    if (phone && seen.has(phone)) errors.push("Faylda takrorlangan raqam");
    if (phone) seen.add(phone);
    return {
      line: i + 2,
      firstName: firstName.slice(0, 60),
      lastName: (lastName || "").slice(0, 60),
      phone,
      parentName: get(r, "parentName").slice(0, 80),
      parentPhone,
      groupName: get(r, "groupName").slice(0, 80),
      errors,
    };
  });

  // Mavjud o‘quvchilar va guruhlar (joriy markaz bo‘yicha)
  const phones = rows.map((r) => r.phone).filter((p): p is string => Boolean(p));
  const [existing, groups] = await Promise.all([
    prisma.user.findMany({ where: { phone: { in: phones }, role: "STUDENT" }, select: { phone: true } }),
    prisma.group.findMany({ where: { status: "ACTIVE" }, select: { name: true } }),
  ]);
  const existingSet = new Set(existing.map((u) => u.phone));
  const groupSet = new Set(groups.map((g) => norm(g.name)));
  for (const r of rows) {
    r.exists = Boolean(r.phone && existingSet.has(r.phone));
    r.groupFound = !r.groupName || groupSet.has(norm(r.groupName));
  }
  return { rows };
}

export interface ImportResult {
  created: number;
  updated: number;
  skipped: number;
  /** Ustoz tasdig‘ini kutayotgan guruhga qo‘shishlar */
  pending: number;
  credentials: { name: string; phone: string; password: string; parentPhone?: string; parentPassword?: string }[];
  errors: { line: number; error: string }[];
}

/** Tasdiqlangan qatorlarni bazaga yozadi (joriy markaz). */
/** `viaRequest` berilsa (operator / cheklangan xodim) — guruhga to‘g‘ridan-to‘g‘ri emas, ustoz tasdig‘i so‘rovi orqali. */
export async function importStudents(rows: ImportRow[], viaRequest?: JWTPayload): Promise<ImportResult> {
  const result: ImportResult = { created: 0, updated: 0, skipped: 0, pending: 0, credentials: [], errors: [] };
  const groups = await prisma.group.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true, courseId: true } });
  const groupByName = new Map(groups.map((g) => [norm(g.name), g]));

  for (const r of rows) {
    if (r.errors.length || !r.phone) {
      result.skipped++;
      continue;
    }
    try {
      let user = await prisma.user.findFirst({ where: { phone: r.phone, role: "STUDENT" }, include: { student: true } });
      let password: string | null = null;
      if (!user) {
        const capacity = await studentCapacityError();
        if (capacity) {
          result.errors.push({ line: r.line, error: capacity });
          result.skipped++;
          continue;
        }
        password = String(randomInt(100000, 1_000_000));
        user = await prisma.user.create({
          data: {
            phone: r.phone,
            firstName: r.firstName,
            lastName: r.lastName,
            role: "STUDENT",
            password: await hashPassword(password),
            student: { create: {} },
          },
          include: { student: true },
        });
        result.created++;
      } else {
        result.updated++;
      }
      const student = user.student ?? (await prisma.student.create({ data: { userId: user.id } }));

      const group = r.groupName ? groupByName.get(norm(r.groupName)) : undefined;
      if (group && viaRequest) {
        try {
          await createJoinRequest(viaRequest, group.id, student.id, "Excel import");
          result.pending++;
        } catch (e) {
          if (e instanceof JoinRequestError) result.errors.push({ line: r.line, error: e.message });
          else throw e;
        }
      } else if (group) {
        await prisma.groupStudent.upsert({
          where: { groupId_studentId: { groupId: group.id, studentId: student.id } },
          create: { groupId: group.id, studentId: student.id },
          update: { isActive: true },
        });
      }

      let parentPassword: string | undefined;
      if (r.parentPhone) {
        const parent = await ensureParentAccount(student.id, { phone: r.parentPhone, name: r.parentName || null });
        if ("error" in parent) result.errors.push({ line: r.line, error: parent.error });
        else if (parent.password) parentPassword = parent.password;
      }
      if (password || parentPassword) {
        result.credentials.push({
          name: `${r.firstName} ${r.lastName}`.trim(),
          phone: r.phone,
          password: password ?? "(avvalgi parol)",
          ...(parentPassword ? { parentPhone: r.parentPhone!, parentPassword } : {}),
        });
      }
    } catch (e) {
      console.error("Import qatori xatosi:", e);
      result.errors.push({ line: r.line, error: "Saqlab bo‘lmadi" });
      result.skipped++;
    }
  }
  return result;
}

/** Namuna fayl. */
export async function importTemplate(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("O‘quvchilar");
  ws.columns = [
    { header: "Ism", key: "first", width: 16 },
    { header: "Familiya", key: "last", width: 18 },
    { header: "Telefon", key: "phone", width: 18 },
    { header: "Ota-ona", key: "parent", width: 20 },
    { header: "Ota-ona telefoni", key: "parentPhone", width: 18 },
    { header: "Guruh", key: "group", width: 24 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.addRow({ first: "Aziz", last: "Rahimov", phone: "+998901112233", parent: "Rahim Rahimov", parentPhone: "+998901112234", group: "Ingliz tili A1 - 1-guruh" });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
