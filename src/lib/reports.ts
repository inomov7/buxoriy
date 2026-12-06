import ExcelJS from "exceljs";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { listDebtors } from "@/lib/debts";

export const REPORT_TYPES = {
  revenue: "Tushum",
  attendance: "Davomat",
  leads: "Lidlar",
  students: "O‘quvchilar",
  debts: "Qarzdorlar",
} as const;
export type ReportType = keyof typeof REPORT_TYPES;

export interface ReportFilter {
  from: Date;
  to: Date; // shu kun ham kiradi
  courseId?: string;
  branchId?: string;
  teacherId?: string;
}

export interface Report {
  title: string;
  columns: { key: string; label: string; money?: boolean }[];
  rows: Record<string, string | number | null>[];
  summary: { label: string; value: string | number }[];
}

const SOURCE: Record<string, string> = { INSTAGRAM: "Instagram", FACEBOOK: "Facebook", TIKTOK: "TikTok", TELEGRAM: "Telegram", PHONE: "Telefon", WEBSITE: "Sayt", ADVERTISEMENT: "Reklama", REFERRAL: "Tavsiya", OTHER: "Boshqa" };
const METHOD: Record<string, string> = { CASH: "Naqd", CLICK: "Click", PAYME: "Payme", BANK_CARD: "Karta", OTHER: "Boshqa" };
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const fullName = (u: { firstName: string; lastName: string } | null | undefined) => (u ? `${u.firstName} ${u.lastName}`.trim() : "—");

function groupWhere(f: ReportFilter): Prisma.GroupWhereInput {
  return { ...(f.courseId ? { courseId: f.courseId } : {}), ...(f.branchId ? { branchId: f.branchId } : {}), ...(f.teacherId ? { teacherId: f.teacherId } : {}) };
}
const hasGroupFilter = (f: ReportFilter) => !!(f.branchId || f.teacherId);

/** Hisobot konstruktori: tur + davr + filial/kurs/ustoz filtrlari. */
export async function buildReport(type: ReportType, f: ReportFilter): Promise<Report> {
  const end = new Date(f.to.getTime() + 86_400_000);
  const gw = groupWhere(f);

  if (type === "revenue") {
    const payments = await prisma.payment.findMany({
      where: {
        status: { in: ["SUCCESS", "PARTIAL"] },
        OR: [{ paidAt: { gte: f.from, lt: end } }, { paidAt: null, createdAt: { gte: f.from, lt: end } }],
        ...(f.courseId ? { courseId: f.courseId } : {}),
        ...(hasGroupFilter(f) ? { student: { groupStudents: { some: { group: gw } } } } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: { amount: true, provider: true, paidAt: true, createdAt: true, note: true, course: { select: { name: true } }, student: { select: { user: { select: { firstName: true, lastName: true, phone: true } } } } },
    });
    const total = payments.reduce((a, p) => a + p.amount, 0);
    const byMethod = new Map<string, number>();
    for (const p of payments) byMethod.set(p.provider, (byMethod.get(p.provider) ?? 0) + p.amount);
    return {
      title: "Tushum",
      columns: [
        { key: "date", label: "Sana" },
        { key: "student", label: "O‘quvchi" },
        { key: "phone", label: "Telefon" },
        { key: "course", label: "Kurs" },
        { key: "method", label: "Usul" },
        { key: "amount", label: "Summa", money: true },
        { key: "note", label: "Izoh" },
      ],
      rows: payments.map((p) => ({
        date: day(p.paidAt ?? p.createdAt),
        student: fullName(p.student.user),
        phone: p.student.user.phone,
        course: p.course.name,
        method: METHOD[p.provider] ?? p.provider,
        amount: p.amount,
        note: p.note,
      })),
      summary: [{ label: "Jami tushum", value: total }, { label: "To‘lovlar soni", value: payments.length }, ...[...byMethod].map(([k, v]) => ({ label: METHOD[k] ?? k, value: v }))],
    };
  }

  if (type === "attendance") {
    const marks = await prisma.attendance.findMany({
      where: { lesson: { date: { gte: f.from, lt: end }, group: gw } },
      select: { status: true, studentId: true, student: { select: { user: { select: { firstName: true, lastName: true } } } }, lesson: { select: { group: { select: { id: true, name: true } } } } },
    });
    const rows = new Map<string, { student: string; group: string; total: number; present: number; late: number; absent: number }>();
    for (const m of marks) {
      const key = `${m.studentId}:${m.lesson.group.id}`;
      const r = rows.get(key) ?? { student: fullName(m.student.user), group: m.lesson.group.name, total: 0, present: 0, late: 0, absent: 0 };
      r.total++;
      if (m.status === "PRESENT") r.present++;
      else if (m.status === "LATE") r.late++;
      else r.absent++;
      rows.set(key, r);
    }
    const list = [...rows.values()].sort((a, b) => a.group.localeCompare(b.group) || a.student.localeCompare(b.student));
    const came = marks.filter((m) => m.status !== "ABSENT").length;
    return {
      title: "Davomat",
      columns: [
        { key: "group", label: "Guruh" },
        { key: "student", label: "O‘quvchi" },
        { key: "total", label: "Darslar" },
        { key: "present", label: "Keldi" },
        { key: "late", label: "Kechikdi" },
        { key: "absent", label: "Kelmadi" },
        { key: "percent", label: "Davomat, %" },
      ],
      rows: list.map((r) => ({ ...r, percent: r.total ? Math.round(((r.present + r.late) / r.total) * 100) : null })),
      summary: [
        { label: "Belgilar", value: marks.length },
        { label: "O‘rtacha davomat", value: marks.length ? `${Math.round((came / marks.length) * 100)}%` : "—" },
      ],
    };
  }

  if (type === "leads") {
    const leads = await prisma.lead.findMany({
      where: { createdAt: { gte: f.from, lt: end }, ...(f.courseId ? { courseId: f.courseId } : {}) },
      orderBy: { createdAt: "desc" },
      select: { name: true, phone: true, source: true, status: true, createdAt: true, rejectionReason: true, course: { select: { name: true } }, operator: { select: { user: { select: { firstName: true, lastName: true } } } }, student: { select: { id: true } } },
    });
    const converted = leads.filter((l) => l.student).length;
    return {
      title: "Lidlar",
      columns: [
        { key: "date", label: "Sana" },
        { key: "name", label: "Ism" },
        { key: "phone", label: "Telefon" },
        { key: "source", label: "Manba" },
        { key: "course", label: "Kurs" },
        { key: "status", label: "Holat" },
        { key: "operator", label: "Operator" },
        { key: "reason", label: "Rad sababi" },
      ],
      rows: leads.map((l) => ({
        date: day(l.createdAt),
        name: l.name,
        phone: l.phone,
        source: SOURCE[l.source] ?? l.source,
        course: l.course?.name ?? null,
        status: l.student ? "O‘quvchi bo‘ldi" : l.status,
        operator: l.operator ? fullName(l.operator.user) : null,
        reason: l.rejectionReason,
      })),
      summary: [
        { label: "Lidlar", value: leads.length },
        { label: "O‘quvchi bo‘ldi", value: converted },
        { label: "Konversiya", value: leads.length ? `${Math.round((converted / leads.length) * 100)}%` : "—" },
      ],
    };
  }

  if (type === "students") {
    const members = await prisma.groupStudent.findMany({
      where: { isActive: true, joinedAt: { lt: end }, group: { ...gw, status: "ACTIVE" } },
      orderBy: { group: { name: "asc" } },
      select: {
        joinedAt: true,
        group: { select: { name: true, courseId: true, course: { select: { name: true } }, branch: { select: { name: true } }, teacher: { select: { user: { select: { firstName: true, lastName: true } } } } } },
        student: { select: { parentPhone: true, user: { select: { firstName: true, lastName: true, phone: true } }, subscriptions: { select: { courseId: true, endDate: true, status: true }, orderBy: { endDate: "desc" } } } },
      },
    });
    const newOnes = members.filter((m) => m.joinedAt >= f.from).length;
    return {
      title: "O‘quvchilar",
      columns: [
        { key: "student", label: "O‘quvchi" },
        { key: "phone", label: "Telefon" },
        { key: "parentPhone", label: "Ota-ona" },
        { key: "group", label: "Guruh" },
        { key: "course", label: "Kurs" },
        { key: "teacher", label: "Ustoz" },
        { key: "branch", label: "Filial" },
        { key: "joined", label: "Qo‘shilgan" },
        { key: "paidUntil", label: "Abonement tugashi" },
      ],
      rows: members.map((m) => {
        const sub = m.student.subscriptions.find((s) => s.courseId === m.group.courseId && s.status !== "CANCELLED");
        return {
          student: fullName(m.student.user),
          phone: m.student.user.phone,
          parentPhone: m.student.parentPhone,
          group: m.group.name,
          course: m.group.course.name,
          teacher: fullName(m.group.teacher.user),
          branch: m.group.branch?.name ?? "Asosiy",
          joined: day(m.joinedAt),
          paidUntil: sub ? `${day(sub.endDate)}${sub.status === "FROZEN" ? " (muzlatilgan)" : ""}` : null,
        };
      }),
      summary: [
        { label: "Faol o‘rinlar", value: members.length },
        { label: "Davrda qo‘shilgan", value: newOnes },
      ],
    };
  }

  // debts — davrga bog‘liq emas, joriy holat
  let debtors = await listDebtors();
  if (f.courseId) debtors = debtors.filter((d) => d.courseId === f.courseId);
  if (hasGroupFilter(f)) {
    const names = new Set((await prisma.group.findMany({ where: gw, select: { name: true } })).map((g) => g.name));
    debtors = debtors.filter((d) => names.has(d.group));
  }
  return {
    title: "Qarzdorlar",
    columns: [
      { key: "student", label: "O‘quvchi" },
      { key: "phone", label: "Telefon" },
      { key: "parentPhone", label: "Ota-ona" },
      { key: "group", label: "Guruh" },
      { key: "course", label: "Kurs" },
      { key: "endDate", label: "Abonement tugagan" },
      { key: "days", label: "Kechikish, kun" },
      { key: "amount", label: "Oylik summa", money: true },
    ],
    rows: debtors.map((d) => ({ student: d.name, phone: d.phone, parentPhone: d.parentPhone, group: d.group, course: d.course, endDate: day(d.endDate), days: d.daysOverdue, amount: d.amount })),
    summary: [
      { label: "Qarzdorlar", value: debtors.length },
      { label: "Jami (oylik)", value: debtors.reduce((a, d) => a + d.amount, 0) },
    ],
  };
}

export async function reportWorkbook(report: Report, period: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(report.title.slice(0, 31));
  ws.addRow([`${report.title} · ${period}`]).font = { bold: true, size: 13 };
  ws.addRow([]);
  const head = ws.addRow(report.columns.map((c) => c.label));
  head.font = { bold: true };
  head.eachCell((cell) => (cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } }));
  for (const r of report.rows) ws.addRow(report.columns.map((c) => r[c.key] ?? ""));
  report.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.min(40, Math.max(12, c.label.length + 4));
    if (c.money) col.numFmt = "#,##0";
  });
  ws.addRow([]);
  for (const s of report.summary) ws.addRow([s.label, s.value]).font = { bold: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
