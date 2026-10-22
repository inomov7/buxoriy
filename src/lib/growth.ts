import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";

/**
 * O'sish moduli: ball (XP), ketma-ket kunlar, nishonlar, reyting, maqsad va oylik hisobot.
 * Ball manbalardan (davomat, baho, test, mashq) "dangasa" hisoblanadi — har so'rovda yangilari
 * qo'shiladi, (studentId, type, refId) noyobligi sababli hech biri ikki marta yozilmaydi.
 */

export const XP_RULES = {
  attendancePresent: 10,
  attendanceLate: 5,
  gradePerPoint: 4, // 5 baho → 20 ball
  quizMax: 30, // 100% test → 30 ball
  practicePerCorrect: 2,
  referral: 100,
} as const;

/** Daraja: har daraja oldingisidan 100 ball ko'proq talab qiladi (100, 300, 600, 1000...). */
export function levelFromXp(xp: number) {
  let level = 1;
  let need = 100;
  let floor = 0;
  while (xp >= floor + need) {
    floor += need;
    level++;
    need += 100;
  }
  return { level, current: xp - floor, next: need };
}

export function dayKey(d: Date) {
  // Server TZ=Asia/Tashkent bo'lishi kerak — kun chegarasi mahalliy vaqt bo'yicha
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function monthKey(d: Date) {
  return dayKey(d).slice(0, 7);
}

export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const from = new Date(y, m - 1, 1);
  const to = new Date(y, m, 1);
  return { from, to };
}

/** Yangi manbalardan ball yozadi (takrorlanmaydi). */
export async function syncStudentXp(studentId: string) {
  const [attendances, grades, submissions, practices] = await Promise.all([
    prisma.attendance.findMany({
      where: { studentId, status: { in: ["PRESENT", "LATE"] } },
      select: { id: true, status: true, createdAt: true },
    }),
    prisma.grade.findMany({ where: { studentId }, select: { id: true, grade: true, createdAt: true } }),
    prisma.homeworkSubmission.findMany({
      where: { studentId, maxScore: { gt: 0 } },
      select: { id: true, score: true, maxScore: true, submittedAt: true },
    }),
    prisma.practiceSession.findMany({ where: { studentId }, select: { id: true, correct: true, createdAt: true } }),
  ]);

  const rows = [
    ...attendances.map((a) => ({
      studentId,
      type: "ATTENDANCE",
      refId: a.id,
      points: a.status === "PRESENT" ? XP_RULES.attendancePresent : XP_RULES.attendanceLate,
      createdAt: a.createdAt,
    })),
    ...grades.map((g) => ({
      studentId,
      type: "GRADE",
      refId: g.id,
      points: Math.max(0, Math.min(5, g.grade)) * XP_RULES.gradePerPoint,
      createdAt: g.createdAt,
    })),
    ...submissions.map((s) => ({
      studentId,
      type: "QUIZ",
      refId: s.id,
      points: Math.round(((s.score ?? 0) / (s.maxScore || 1)) * XP_RULES.quizMax),
      createdAt: s.submittedAt,
    })),
    ...practices.map((p) => ({
      studentId,
      type: "PRACTICE",
      refId: p.id,
      points: p.correct * XP_RULES.practicePerCorrect,
      createdAt: p.createdAt,
    })),
  ].filter((r) => r.points > 0);

  if (rows.length) await prisma.xpEvent.createMany({ data: rows, skipDuplicates: true });
}

/** Ketma-ket faol kunlar (bugun hali faollik bo'lmasa — kechagacha hisoblanadi). */
export function computeStreak(days: Set<string>, now = new Date()) {
  const today = dayKey(now);
  const cursor = new Date(now);
  if (!days.has(today)) cursor.setDate(cursor.getDate() - 1);
  let current = 0;
  while (days.has(dayKey(cursor))) {
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }
  // Eng uzun seriya
  const sorted = [...days].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const d of sorted) {
    const date = new Date(`${d}T12:00:00`);
    run = prev && Math.round((date.getTime() - prev.getTime()) / 86_400_000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = date;
  }
  return { current, best: Math.max(best, current), todayDone: days.has(today) };
}

export interface Badge {
  id: string;
  title: string;
  description: string;
  icon: string;
  earned: boolean;
  progress: number; // 0..1
}

interface BadgeStats {
  xp: number;
  bestStreak: number;
  presentCount: number;
  perfectQuizzes: number;
  practiceDays: number;
  cardsLearned: number;
  monthPerfectAttendance: boolean;
  referralsRewarded: number;
}

function buildBadges(s: BadgeStats): Badge[] {
  const b = (id: string, title: string, description: string, icon: string, value: number, target: number): Badge => ({
    id,
    title,
    description,
    icon,
    earned: value >= target,
    progress: Math.min(1, value / target),
  });
  return [
    b("first100", "Birinchi 100 ball", "100 ball to'plang", "star", s.xp, 100),
    b("xp1000", "Ming ball", "1000 ball to'plang", "trophy", s.xp, 1000),
    b("streak7", "Bir hafta olov", "7 kun ketma-ket o'qing", "fire", s.bestStreak, 7),
    b("streak30", "Temir iroda", "30 kun ketma-ket o'qing", "bolt", s.bestStreak, 30),
    b("lessons10", "Faol o'quvchi", "10 ta darsga keling", "school", s.presentCount, 10),
    b("lessons50", "Sodiq o'quvchi", "50 ta darsga keling", "medal", s.presentCount, 50),
    b("perfect", "A'lochi", "Testni 100% yeching", "check", s.perfectQuizzes, 1),
    b("practice10", "Mashqchi", "10 kun kunlik mashq qiling", "dumbbell", s.practiceDays, 10),
    b("cards50", "So'z boyligi", "50 ta so'zni yodlang", "cards", s.cardsLearned, 50),
    b("monthPerfect", "Bir oy darsni qoldirmadi", "Oy davomida 100% davomat", "calendar", s.monthPerfectAttendance ? 1 : 0, 1),
    b("friend", "Do'st olib keldi", "Taklif qilgan do'stingiz o'qishga kirsin", "users", s.referralsRewarded, 1),
  ];
}

/** O'quvchining o'sish markazi uchun barcha ma'lumot. */
export async function growthSummary(studentId: string, groupId: string | null) {
  await syncStudentXp(studentId);
  const now = new Date();
  const month = monthKey(now);
  const { from: monthFrom } = monthRange(month);
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  weekStart.setHours(0, 0, 0, 0);

  const [events, goal, presentCount, perfectQuizzes, practiceDays, cardsLearned, referralsRewarded, monthAttendance] =
    await Promise.all([
      prisma.xpEvent.findMany({ where: { studentId }, select: { points: true, createdAt: true } }),
      prisma.studentGoal.findUnique({ where: { studentId_month: { studentId, month } } }),
      prisma.attendance.count({ where: { studentId, status: { in: ["PRESENT", "LATE"] } } }),
      prisma.homeworkSubmission.count({ where: { studentId, maxScore: { gt: 0 }, grade: 100 } }),
      prisma.practiceSession.groupBy({ by: ["day"], where: { studentId } }).then((r) => r.length),
      prisma.flashcardReview.count({ where: { studentId, box: { gte: 4 } } }),
      prisma.referral.count({ where: { referrerId: studentId, status: "REWARDED" } }),
      prisma.attendance.findMany({
        where: { studentId, lesson: { date: { gte: monthFrom } } },
        select: { status: true },
      }),
    ]);

  const xp = events.reduce((s, e) => s + e.points, 0);
  const weekXp = events.filter((e) => e.createdAt >= weekStart).reduce((s, e) => s + e.points, 0);
  const monthXp = events.filter((e) => e.createdAt >= monthFrom).reduce((s, e) => s + e.points, 0);
  const days = new Set(events.map((e) => dayKey(e.createdAt)));
  const streak = computeStreak(days, now);

  const monthPresent = monthAttendance.filter((a) => a.status !== "ABSENT").length;
  const monthAttendancePct = monthAttendance.length ? Math.round((monthPresent / monthAttendance.length) * 100) : 0;
  const goalTargets = goal ?? { lessons: 12, attendance: 90, xp: 500 };

  const leaderboard = groupId ? await groupLeaderboard(groupId, weekStart) : [];
  const rank = leaderboard.findIndex((r) => r.studentId === studentId);

  return {
    xp,
    level: levelFromXp(xp),
    weekXp,
    monthXp,
    streak,
    badges: buildBadges({
      xp,
      bestStreak: streak.best,
      presentCount,
      perfectQuizzes,
      practiceDays,
      cardsLearned,
      monthPerfectAttendance: monthAttendance.length >= 4 && monthPresent === monthAttendance.length,
      referralsRewarded,
    }),
    goal: {
      month,
      custom: Boolean(goal),
      targets: { lessons: goalTargets.lessons, attendance: goalTargets.attendance, xp: goalTargets.xp },
      progress: { lessons: monthPresent, attendance: monthAttendancePct, xp: monthXp },
    },
    leaderboard: leaderboard.slice(0, 10),
    rank: rank >= 0 ? rank + 1 : null,
    groupSize: leaderboard.length,
  };
}

/** Guruhning haftalik reytingi (shu haftadagi ball bo'yicha). */
export async function groupLeaderboard(groupId: string, since: Date) {
  const members = await prisma.groupStudent.findMany({
    where: { groupId, isActive: true },
    select: { studentId: true, student: { select: { user: { select: { firstName: true, lastName: true, avatar: true } } } } },
  });
  // Reytingdagi hamma uchun ball yangilanadi — aks holda ilovani ochmagan o'quvchilar 0 ko'rinadi
  await Promise.all(members.map((m) => syncStudentXp(m.studentId)));
  const sums = await prisma.xpEvent.groupBy({
    by: ["studentId"],
    where: { studentId: { in: members.map((m) => m.studentId) }, createdAt: { gte: since } },
    _sum: { points: true },
  });
  const byId = new Map(sums.map((s) => [s.studentId, s._sum.points ?? 0]));
  return members
    .map((m) => ({
      studentId: m.studentId,
      name: `${m.student.user.firstName} ${m.student.user.lastName}`,
      avatar: m.student.user.avatar,
      xp: byId.get(m.studentId) ?? 0,
    }))
    .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
}

export function startOfWeek(now = new Date()) {
  const d = new Date(now);
  d.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Oylik hisobot (ilova, CRM va PDF uchun bir xil ma'lumot). */
export async function monthlyReport(studentId: string, month: string) {
  await syncStudentXp(studentId);
  const { from, to } = monthRange(month);
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    select: {
      user: { select: { firstName: true, lastName: true, phone: true } },
      groupStudents: { where: { isActive: true }, select: { group: { select: { id: true, name: true, course: { select: { name: true } } } } } },
    },
  });
  if (!student) return null;
  const groupIds = student.groupStudents.map((g) => g.group.id);

  const [attendances, grades, homeworks, submissions, xp, practice, absences] = await Promise.all([
    prisma.attendance.findMany({
      where: { studentId, lesson: { date: { gte: from, lt: to } } },
      select: { status: true },
    }),
    prisma.grade.findMany({ where: { studentId, createdAt: { gte: from, lt: to } }, select: { grade: true } }),
    prisma.homework.count({ where: { groupId: { in: groupIds }, dueDate: { gte: from, lt: to } } }),
    prisma.homeworkSubmission.findMany({
      where: { studentId, homework: { dueDate: { gte: from, lt: to } } },
      select: { grade: true },
    }),
    prisma.xpEvent.aggregate({ where: { studentId, createdAt: { gte: from, lt: to } }, _sum: { points: true } }),
    prisma.practiceSession.findMany({ where: { studentId, createdAt: { gte: from, lt: to } }, select: { day: true, total: true, correct: true } }),
    prisma.absenceNotice.count({ where: { studentId, date: { gte: from, lt: to } } }),
  ]);

  const present = attendances.filter((a) => a.status === "PRESENT").length;
  const late = attendances.filter((a) => a.status === "LATE").length;
  const absent = attendances.filter((a) => a.status === "ABSENT").length;
  const avgGrade = grades.length ? grades.reduce((s, g) => s + g.grade, 0) / grades.length : null;
  const avgHomework = submissions.length
    ? Math.round(submissions.reduce((s, x) => s + (x.grade ?? 0), 0) / submissions.length)
    : null;
  const practiceTotal = practice.reduce((s, p) => s + p.total, 0);
  const practiceCorrect = practice.reduce((s, p) => s + p.correct, 0);

  return {
    month,
    student: {
      name: `${student.user.firstName} ${student.user.lastName}`,
      phone: student.user.phone,
      groups: student.groupStudents.map((g) => `${g.group.name} (${g.group.course.name})`),
    },
    attendance: {
      total: attendances.length,
      present,
      late,
      absent,
      percent: attendances.length ? Math.round(((present + late) / attendances.length) * 100) : null,
      noticesSent: absences,
    },
    grades: { count: grades.length, average: avgGrade === null ? null : Math.round(avgGrade * 10) / 10 },
    homework: { assigned: homeworks, submitted: submissions.length, missed: Math.max(0, homeworks - submissions.length), averagePercent: avgHomework },
    practice: {
      days: new Set(practice.map((p) => p.day)).size,
      answered: practiceTotal,
      accuracy: practiceTotal ? Math.round((practiceCorrect / practiceTotal) * 100) : null,
    },
    xp: xp._sum.points ?? 0,
  };
}

export type MonthlyReport = NonNullable<Awaited<ReturnType<typeof monthlyReport>>>;

/** Hisobotning qisqa matni (SMS / ulashish uchun). */
export function reportSummaryText(r: MonthlyReport, centerName: string) {
  const parts = [
    `${centerName}: ${r.student.name} — ${r.month} oy hisoboti.`,
    `Davomat: ${r.attendance.present + r.attendance.late}/${r.attendance.total}${r.attendance.percent !== null ? ` (${r.attendance.percent}%)` : ""}.`,
    r.grades.average !== null ? `O'rtacha baho: ${r.grades.average}.` : null,
    `Vazifalar: ${r.homework.submitted}/${r.homework.assigned}.`,
    `Ball: ${r.xp}.`,
  ];
  return parts.filter(Boolean).join(" ");
}

/** O'quvchining taklif kodi (bo'lmasa yaratiladi): masalan ALI-7K3Q */
export async function ensureReferralCode(studentId: string) {
  const s = await prisma.student.findUnique({
    where: { id: studentId },
    select: { referralCode: true, user: { select: { firstName: true } } },
  });
  if (!s) throw new Error("O'quvchi topilmadi");
  if (s.referralCode) return s.referralCode;
  const prefix = (s.user.firstName.replace(/[^A-Za-z]/g, "").slice(0, 3) || "ALF").toUpperCase();
  for (let i = 0; i < 5; i++) {
    const code = `${prefix}-${randomBytes(3).toString("base64").replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 4).padEnd(4, "7")}`;
    try {
      await prisma.student.update({ where: { id: studentId }, data: { referralCode: code } });
      return code;
    } catch {
      // band — yana urinib ko'ramiz
    }
  }
  throw new Error("Taklif kodini yaratib bo'lmadi");
}
