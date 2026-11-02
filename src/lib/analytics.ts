import { prisma } from "@/lib/db";
import { listDebtors } from "@/lib/debts";

const DAY = 86_400_000;
/** Baho 0–100 yoki 1–5 shkalada kiritilishi mumkin — 100 ballga keltiriladi. */
export const gradeTo100 = (g: number) => (g <= 5 ? g * 20 : g);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

export interface TeacherScore {
  teacherId: string;
  name: string;
  groups: number;
  students: number;
  lessons: number;
  attendance: number | null;
  avgGrade: number | null;
  retention: number | null;
  rating: number | null;
  ratingCount: number;
  score: number | null;
}

/**
 * Ustoz samaradorligi (oxirgi `days` kun): davomat 30%, baholar 25%, o‘quvchini saqlab qolish 30%, so‘rovnoma bahosi 15%.
 * Ma’lumoti yo‘q ko‘rsatkich hisobdan chiqariladi va qolganlari qayta tortiladi.
 */
export async function teacherScores(days = 90, onlyTeacherId?: string): Promise<TeacherScore[]> {
  const since = new Date(Date.now() - days * DAY);
  const teachers = await prisma.teacher.findMany({
    where: { user: { isActive: true }, ...(onlyTeacherId ? { id: onlyTeacherId } : {}) },
    select: {
      id: true,
      user: { select: { firstName: true, lastName: true } },
      groups: {
        where: { status: { in: ["ACTIVE", "COMPLETED"] } },
        select: { id: true, status: true, students: { select: { isActive: true, joinedAt: true, leftAt: true } } },
      },
    },
  });
  const ids = teachers.map((t) => t.id);
  const [lessons, ratings] = await Promise.all([
    prisma.lesson.findMany({
      where: { teacherId: { in: ids }, date: { gte: since, lte: new Date() } },
      select: { teacherId: true, attendances: { select: { status: true } }, grades: { select: { grade: true } } },
    }),
    prisma.surveyResponse.findMany({ where: { teacherId: { in: ids }, teacherScore: { not: null }, createdAt: { gte: since } }, select: { teacherId: true, teacherScore: true } }),
  ]);

  return teachers
    .map((t) => {
      const own = lessons.filter((l) => l.teacherId === t.id);
      const marks = own.flatMap((l) => l.attendances);
      const attendance = marks.length ? (marks.filter((a) => a.status !== "ABSENT").length / marks.length) * 100 : null;
      const avgGrade = avg(own.flatMap((l) => l.grades.map((g) => gradeTo100(g.grade))));
      // Saqlab qolish: davr ichida guruhda bo‘lganlardan nechtasi chiqib ketmagan (tugagan guruh — chiqish emas)
      const members = t.groups.flatMap((g) => g.students.filter((s) => !s.leftAt || s.leftAt >= since).map((s) => ({ ...s, completed: g.status === "COMPLETED" })));
      const left = members.filter((m) => !m.isActive && !m.completed && m.leftAt && m.leftAt >= since).length;
      const retention = members.length ? ((members.length - left) / members.length) * 100 : null;
      const rs = ratings.filter((r) => r.teacherId === t.id).map((r) => r.teacherScore!);
      const rating = avg(rs);
      const parts: [number | null, number][] = [
        [attendance, 0.3],
        [avgGrade, 0.25],
        [retention, 0.3],
        [rating === null ? null : (rating / 5) * 100, 0.15],
      ];
      const known = parts.filter(([v]) => v !== null) as [number, number][];
      const weight = known.reduce((a, [, w]) => a + w, 0);
      const score = weight >= 0.3 ? Math.round(known.reduce((a, [v, w]) => a + v * w, 0) / weight) : null;
      return {
        teacherId: t.id,
        name: `${t.user.firstName} ${t.user.lastName}`.trim(),
        groups: t.groups.filter((g) => g.status === "ACTIVE").length,
        students: t.groups.filter((g) => g.status === "ACTIVE").reduce((a, g) => a + g.students.filter((s) => s.isActive).length, 0),
        lessons: own.length,
        attendance: round1(attendance),
        avgGrade: round1(avgGrade),
        retention: round1(retention),
        rating: round1(rating),
        ratingCount: rs.length,
        score,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

export interface ChurnRisk {
  studentId: string;
  name: string;
  phone: string;
  parentPhone: string | null;
  group: string;
  score: number;
  reasons: string[];
  followUp: { id: string; status: string; note: string | null; createdAt: Date } | null;
}

/**
 * Ketish xavfi (0–100): oxirgi 30 kun qoldirishlar (≤35), ketma-ket qoldirish (≤10), baho tushishi (≤20),
 * to‘lov kechikishi (≤25), 14+ kun darsda ko‘rinmaslik (≤10). `min` dan past ballar qaytarilmaydi.
 */
export async function churnRisks(min = 40, now = new Date()): Promise<ChurnRisk[]> {
  const d30 = new Date(now.getTime() - 30 * DAY);
  const d90 = new Date(now.getTime() - 90 * DAY);
  const members = await prisma.groupStudent.findMany({
    where: { isActive: true, group: { status: "ACTIVE" }, student: { user: { isActive: true } }, joinedAt: { lte: new Date(now.getTime() - 14 * DAY) } },
    select: {
      group: { select: { name: true } },
      student: {
        select: {
          id: true,
          parentPhone: true,
          user: { select: { firstName: true, lastName: true, phone: true } },
          subscriptions: { where: { status: "FROZEN" }, select: { id: true }, take: 1 },
          attendances: { where: { lesson: { date: { gte: d90, lte: now } } }, select: { status: true, lesson: { select: { date: true } } } },
          grades: { where: { lesson: { date: { gte: d90, lte: now } } }, select: { grade: true, lesson: { select: { date: true } } } },
        },
      },
    },
  });
  const debts = new Map<string, number>();
  for (const d of await listDebtors(now)) debts.set(d.studentId, Math.max(debts.get(d.studentId) ?? 0, d.daysOverdue));

  const seen = new Set<string>();
  const out: Omit<ChurnRisk, "followUp">[] = [];
  for (const m of members) {
    const s = m.student;
    if (seen.has(s.id) || s.subscriptions.length) continue; // muzlatilgan abonement — ataylab tanaffus
    seen.add(s.id);
    const reasons: string[] = [];
    let score = 0;

    const recent = s.attendances.filter((a) => a.lesson.date >= d30).sort((a, b) => b.lesson.date.getTime() - a.lesson.date.getTime());
    const absent = recent.filter((a) => a.status === "ABSENT").length;
    if (recent.length >= 2 && absent) {
      const share = absent / recent.length;
      score += Math.round(Math.min(1, share / 0.6) * 35);
      if (share >= 0.25) reasons.push(`30 kunda ${absent}/${recent.length} dars qoldirgan`);
    }
    let streak = 0;
    for (const a of recent) {
      if (a.status !== "ABSENT") break;
      streak++;
    }
    if (streak >= 2) {
      score += Math.min(10, streak * 4);
      reasons.push(`ketma-ket ${streak} dars kelmagan`);
    }

    const gNow = avg(s.grades.filter((g) => g.lesson.date >= d30).map((g) => gradeTo100(g.grade)));
    const gBefore = avg(s.grades.filter((g) => g.lesson.date < d30).map((g) => gradeTo100(g.grade)));
    if (gNow !== null && gBefore !== null && gBefore - gNow >= 8) {
      score += Math.round(Math.min(1, (gBefore - gNow) / 25) * 20);
      reasons.push(`baholari tushgan: ${Math.round(gBefore)} → ${Math.round(gNow)}`);
    }

    const overdue = debts.get(s.id);
    if (overdue !== undefined && overdue > 0) {
      score += Math.round(Math.min(1, overdue / 30) * 25);
      reasons.push(`to‘lov ${overdue} kun kechikkan`);
    }

    const lastSeen = s.attendances.filter((a) => a.status !== "ABSENT").reduce<Date | null>((a, x) => (!a || x.lesson.date > a ? x.lesson.date : a), null);
    const idle = lastSeen ? Math.floor((now.getTime() - lastSeen.getTime()) / DAY) : null;
    if (idle !== null ? idle >= 14 : s.attendances.length > 0) {
      score += 10;
      reasons.push(idle !== null ? `${idle} kundan beri darsda ko‘rinmagan` : "umuman darsga kelmagan");
    }

    score = Math.min(100, score);
    if (score >= min && reasons.length) {
      out.push({
        studentId: s.id,
        name: `${s.user.firstName} ${s.user.lastName}`.trim(),
        phone: s.user.phone,
        parentPhone: s.parentPhone,
        group: m.group.name,
        score,
        reasons,
      });
    }
  }
  const follow = await prisma.studentFollowUp.findMany({
    where: { studentId: { in: out.map((r) => r.studentId) }, OR: [{ status: "OPEN" }, { doneAt: { gte: d30 } }] },
    orderBy: { createdAt: "desc" },
  });
  return out
    .map((r) => {
      const f = follow.find((x) => x.studentId === r.studentId);
      return { ...r, followUp: f ? { id: f.id, status: f.status, note: f.note, createdAt: f.createdAt } : null };
    })
    .sort((a, b) => b.score - a.score);
}
