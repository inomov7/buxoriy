import ExcelJS from "exceljs";
import { systemPrisma } from "@/lib/db";

/**
 * Markazning barcha asosiy ma'lumotlari bitta Excel faylda (markaz egasi uchun va Creator uchun).
 * Filtrlar aniq centerId bilan — kim chaqirishidan qat'i nazar faqat shu markaz.
 */
export async function centerWorkbook(centerId: string): Promise<Buffer> {
  const user = { centerId };
  const [students, staff, courses, groups, payments, attendance, grades, leads] = await Promise.all([
    systemPrisma.student.findMany({
      where: { user },
      orderBy: { createdAt: "asc" },
      include: {
        user: { select: { firstName: true, lastName: true, phone: true, isActive: true } },
        groupStudents: { where: { isActive: true }, select: { group: { select: { name: true } } } },
      },
    }),
    systemPrisma.user.findMany({
      where: { centerId, role: { in: ["OWNER", "TEACHER", "CALL_CENTER"] } },
      select: { firstName: true, lastName: true, phone: true, role: true, isActive: true, createdAt: true },
    }),
    systemPrisma.course.findMany({ where: { centerId }, select: { name: true, price: true, subscriptionDays: true, isActive: true } }),
    systemPrisma.group.findMany({
      where: { course: { centerId } },
      select: {
        name: true,
        status: true,
        startDate: true,
        course: { select: { name: true } },
        teacher: { select: { user: { select: { firstName: true, lastName: true } } } },
        branch: { select: { name: true } },
        _count: { select: { students: { where: { isActive: true } } } },
      },
    }),
    systemPrisma.payment.findMany({
      where: { student: { user } },
      orderBy: { createdAt: "desc" },
      select: {
        amount: true,
        provider: true,
        status: true,
        createdAt: true,
        note: true,
        course: { select: { name: true } },
        student: { select: { user: { select: { firstName: true, lastName: true, phone: true } } } },
      },
    }),
    systemPrisma.attendance.findMany({
      where: { student: { user }, lesson: { date: { gte: new Date(Date.now() - 365 * 86_400_000) } } },
      orderBy: { lesson: { date: "desc" } },
      select: {
        status: true,
        lesson: { select: { date: true, group: { select: { name: true } } } },
        student: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    }),
    systemPrisma.grade.findMany({
      where: { student: { user } },
      orderBy: { createdAt: "desc" },
      select: {
        grade: true,
        createdAt: true,
        lesson: { select: { date: true, group: { select: { name: true } } } },
        student: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    }),
    systemPrisma.lead.findMany({
      where: { centerId },
      orderBy: { createdAt: "desc" },
      select: { name: true, phone: true, source: true, status: true, createdAt: true, note: true },
    }),
  ]);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Alif Edu";
  const sheet = (name: string, columns: { header: string; key: string; width: number }[], rows: Record<string, unknown>[]) => {
    const ws = wb.addWorksheet(name);
    ws.columns = columns;
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.addRows(rows);
  };
  const name = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`.trim();

  sheet(
    "O‘quvchilar",
    [
      { header: "Ism", key: "name", width: 28 },
      { header: "Telefon", key: "phone", width: 16 },
      { header: "Ota-ona", key: "parent", width: 22 },
      { header: "Ota-ona tel.", key: "parentPhone", width: 16 },
      { header: "Guruhlar", key: "groups", width: 30 },
      { header: "Faol", key: "active", width: 8 },
      { header: "Qo‘shilgan", key: "createdAt", width: 14 },
    ],
    students.map((s) => ({
      name: name(s.user),
      phone: s.user.phone,
      parent: s.parentName ?? "",
      parentPhone: s.parentPhone ?? "",
      groups: s.groupStudents.map((g) => g.group.name).join(", "),
      active: s.user.isActive ? "ha" : "yo‘q",
      createdAt: s.createdAt,
    }))
  );
  sheet(
    "Xodimlar",
    [
      { header: "Ism", key: "name", width: 28 },
      { header: "Telefon", key: "phone", width: 16 },
      { header: "Rol", key: "role", width: 14 },
      { header: "Faol", key: "active", width: 8 },
    ],
    staff.map((u) => ({ name: name(u), phone: u.phone, role: u.role, active: u.isActive ? "ha" : "yo‘q" }))
  );
  sheet(
    "Kurslar",
    [
      { header: "Kurs", key: "name", width: 30 },
      { header: "Narx", key: "price", width: 14 },
      { header: "Kun", key: "days", width: 8 },
      { header: "Faol", key: "active", width: 8 },
    ],
    courses.map((c) => ({ name: c.name, price: c.price, days: c.subscriptionDays, active: c.isActive ? "ha" : "yo‘q" }))
  );
  sheet(
    "Guruhlar",
    [
      { header: "Guruh", key: "name", width: 28 },
      { header: "Kurs", key: "course", width: 24 },
      { header: "Ustoz", key: "teacher", width: 24 },
      { header: "Filial", key: "branch", width: 18 },
      { header: "O‘quvchilar", key: "students", width: 12 },
      { header: "Holat", key: "status", width: 12 },
    ],
    groups.map((g) => ({
      name: g.name,
      course: g.course.name,
      teacher: name(g.teacher.user),
      branch: g.branch?.name ?? "",
      students: g._count.students,
      status: g.status,
    }))
  );
  sheet(
    "To‘lovlar",
    [
      { header: "Sana", key: "date", width: 14 },
      { header: "O‘quvchi", key: "student", width: 28 },
      { header: "Telefon", key: "phone", width: 16 },
      { header: "Kurs", key: "course", width: 24 },
      { header: "Summa", key: "amount", width: 14 },
      { header: "Usul", key: "provider", width: 10 },
      { header: "Holat", key: "status", width: 12 },
    ],
    payments.map((p) => ({
      date: p.createdAt,
      student: name(p.student.user),
      phone: p.student.user.phone,
      course: p.course.name,
      amount: p.amount,
      provider: p.provider,
      status: p.status,
    }))
  );
  sheet(
    "Davomat",
    [
      { header: "Sana", key: "date", width: 14 },
      { header: "Guruh", key: "group", width: 24 },
      { header: "O‘quvchi", key: "student", width: 28 },
      { header: "Holat", key: "status", width: 12 },
    ],
    attendance.map((a) => ({ date: a.lesson.date, group: a.lesson.group.name, student: name(a.student.user), status: a.status }))
  );
  sheet(
    "Baholar",
    [
      { header: "Sana", key: "date", width: 14 },
      { header: "Guruh", key: "group", width: 24 },
      { header: "O‘quvchi", key: "student", width: 28 },
      { header: "Baho", key: "grade", width: 8 },
    ],
    grades.map((g) => ({ date: g.lesson.date, group: g.lesson.group.name, student: name(g.student.user), grade: g.grade }))
  );
  sheet(
    "Leadlar",
    [
      { header: "Sana", key: "date", width: 14 },
      { header: "Ism", key: "name", width: 24 },
      { header: "Telefon", key: "phone", width: 16 },
      { header: "Manba", key: "source", width: 12 },
      { header: "Holat", key: "status", width: 16 },
      { header: "Izoh", key: "note", width: 40 },
    ],
    leads.map((l) => ({ date: l.createdAt, name: l.name, phone: l.phone, source: l.source, status: l.status, note: l.note ?? "" }))
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function xlsxResponseHeaders(fileName: string) {
  return {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "private, no-store",
  };
}
