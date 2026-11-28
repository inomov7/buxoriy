import type { JWTPayload } from "@/lib/jwt";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notifyUsers } from "@/lib/notify";
import { parentUsersOf } from "@/lib/parents";
import { isFullOwner } from "@/lib/permissions";
import { telegramToUsers } from "@/lib/telegram";
import { attachPaymentsToGroup } from "@/lib/attribution";

const DAY = 86_400_000;
const fullName = (u: { firstName: string; lastName: string } | null | undefined) => (u ? `${u.firstName} ${u.lastName}`.trim() : "—");

export class JoinRequestError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/**
 * Guruhga qo‘shishni kim tasdiqsiz qila oladi: faqat to‘liq huquqli super admin.
 * Operator (CALL_CENTER) va cheklangan rolli xodim qo‘shsa — ustozga so‘rov ketadi.
 */
export async function needsTeacherApproval(session: JWTPayload) {
  return !(await isFullOwner(session.userId, session.role));
}

async function groupInfo(groupId: string) {
  const group = await prisma.group.findUnique({
    where: { id: groupId },
    select: {
      id: true,
      name: true,
      status: true,
      courseId: true,
      maxStudents: true,
      teacher: { select: { userId: true } },
      _count: { select: { students: { where: { isActive: true } } } },
    },
  });
  if (!group || group.status !== "ACTIVE") throw new JoinRequestError("Guruh topilmadi yoki faol emas", 404);
  return group;
}

/** So‘rov yaratish: guruh faol, o‘quvchi a’zo emas va kutilayotgan so‘rov yo‘q bo‘lsa. Ustozga xabar boradi. */
export async function createJoinRequest(session: JWTPayload, groupId: string, studentId: string, note?: string | null) {
  const group = await groupInfo(groupId);
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { id: true, user: { select: { firstName: true, lastName: true } } } });
  if (!student) throw new JoinRequestError("O‘quvchi topilmadi", 404);
  const member = await prisma.groupStudent.findFirst({ where: { groupId, studentId, isActive: true }, select: { id: true } });
  if (member) throw new JoinRequestError("O‘quvchi allaqachon shu guruhda", 409);
  const pending = await prisma.groupJoinRequest.findFirst({ where: { groupId, studentId, status: "PENDING" }, select: { id: true } });
  if (pending) return { id: pending.id, existing: true };
  if (group._count.students >= group.maxStudents) throw new JoinRequestError(`Guruhda bo‘sh joy yo‘q (${group.maxStudents} o‘rin)`, 409);

  const req = await prisma.groupJoinRequest.create({
    data: { groupId, studentId, requestedById: session.userId, note: note?.trim().slice(0, 300) || null },
  });
  const who = fullName(student.user);
  const by = `${session.firstName} ${session.lastName}`.trim();
  await notifyUsers([group.teacher.userId], {
    type: "NEW_STUDENT",
    title: "Guruhga qo‘shish so‘rovi",
    body: `${who} → ${group.name}. Yubordi: ${by}. Tasdiqlang yoki rad eting.`,
    data: { joinRequestId: req.id },
  }).catch(() => 0);
  await telegramToUsers([group.teacher.userId], `🆕 Guruhga qo‘shish so‘rovi\n${who} → ${group.name}\nYubordi: ${by}\nCRM → Bosh sahifa → «Qo‘shilish so‘rovlari»`).catch(() => 0);
  await audit(session.userId, "JOIN_REQUEST_CREATE", "GroupJoinRequest", req.id, { newValue: { groupId, studentId } });
  return { id: req.id, existing: false };
}

async function decidable(session: JWTPayload, id: string) {
  const req = await prisma.groupJoinRequest.findFirst({ where: { id } });
  if (!req) throw new JoinRequestError("So‘rov topilmadi", 404);
  if (req.status !== "PENDING") throw new JoinRequestError("So‘rov allaqachon ko‘rib chiqilgan", 409);
  const group = await groupInfo(req.groupId);
  const allowed = session.role === "TEACHER" ? group.teacher.userId === session.userId : await isFullOwner(session.userId, session.role);
  if (!allowed) throw new JoinRequestError("Bu so‘rovni faqat guruh ustozi tasdiqlaydi", 403);
  return { req, group };
}

/**
 * Tasdiqlash: o‘quvchi guruhga qo‘shiladi. Kutish paytida to‘langan abonement kunlari yonib ketmasligi uchun
 * so‘rovdan keyin boshlangan abonement tasdiqlangan kungacha suriladi.
 */
export async function approveJoinRequest(session: JWTPayload, id: string) {
  const { req, group } = await decidable(session, id);
  if (group._count.students >= group.maxStudents) throw new JoinRequestError(`Guruhda bo‘sh joy qolmagan (${group.maxStudents} o‘rin)`, 409);
  const now = new Date();
  const shiftMs = Math.max(0, now.getTime() - req.createdAt.getTime());

  await prisma.$transaction(async (tx) => {
    const done = await tx.groupJoinRequest.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "APPROVED", decidedById: session.userId, decidedAt: now },
    });
    if (!done.count) throw new JoinRequestError("So‘rov allaqachon ko‘rib chiqilgan", 409);
    const existing = await tx.groupStudent.findFirst({ where: { groupId: req.groupId, studentId: req.studentId } });
    if (existing) await tx.groupStudent.update({ where: { id: existing.id }, data: { isActive: true, leftAt: null, joinedAt: now } });
    else await tx.groupStudent.create({ data: { groupId: req.groupId, studentId: req.studentId, joinedAt: now } });
    if (shiftMs >= DAY) {
      const subs = await tx.subscription.findMany({
        where: { studentId: req.studentId, courseId: group.courseId, status: "ACTIVE", startDate: { gte: req.createdAt } },
        select: { id: true, startDate: true, endDate: true },
      });
      for (const s of subs) {
        await tx.subscription.update({
          where: { id: s.id },
          data: { startDate: new Date(s.startDate.getTime() + shiftMs), endDate: new Date(s.endDate.getTime() + shiftMs) },
        });
      }
    }
  });

  const student = await prisma.student.findUnique({ where: { id: req.studentId }, select: { userId: true, user: { select: { firstName: true, lastName: true } } } });
  const parents = await parentUsersOf([req.studentId]);
  const parentIds = parents.get(req.studentId) ?? [];
  await notifyUsers([req.requestedById], { type: "NEW_STUDENT", title: "So‘rov tasdiqlandi", body: `${fullName(student?.user)} ${group.name} guruhiga qo‘shildi` }).catch(() => 0);
  if (student) {
    await notifyUsers([student.userId, ...parentIds], { type: "NEW_STUDENT", title: "Guruhga qo‘shildingiz", body: group.name }).catch(() => 0);
  }
  // Kutib turgan to‘lovlarga shu guruh/ustoz yoziladi
  await attachPaymentsToGroup(req.studentId, req.groupId).catch(() => 0);
  await audit(session.userId, "JOIN_REQUEST_APPROVE", "GroupJoinRequest", id, { newValue: { groupId: req.groupId, studentId: req.studentId } });
}

/** Rad etish: sabab majburiy; so‘rov yuborgan xodimga xabar. To‘lov bo‘lsa — super admin qaytaradi yoki boshqa guruhga yo‘naltiradi. */
export async function rejectJoinRequest(session: JWTPayload, id: string, reason: string) {
  const clean = reason.trim().slice(0, 300);
  if (clean.length < 3) throw new JoinRequestError("Rad etish sababini yozing");
  const { req, group } = await decidable(session, id);
  const done = await prisma.groupJoinRequest.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "REJECTED", decidedById: session.userId, decidedAt: new Date(), reason: clean },
  });
  if (!done.count) throw new JoinRequestError("So‘rov allaqachon ko‘rib chiqilgan", 409);
  const student = await prisma.student.findUnique({ where: { id: req.studentId }, select: { user: { select: { firstName: true, lastName: true } } } });
  const owners = await prisma.user.findMany({ where: { role: "OWNER", isActive: true }, select: { id: true } });
  await notifyUsers([req.requestedById, ...owners.map((o) => o.id)], {
    type: "NEW_STUDENT",
    title: "Guruhga qo‘shish rad etildi",
    body: `${fullName(student?.user)} → ${group.name}: ${clean}`,
  }).catch(() => 0);
  await audit(session.userId, "JOIN_REQUEST_REJECT", "GroupJoinRequest", id, { newValue: { reason: clean } });
}

/** So‘rov yuborgan xodim (yoki super admin) ko‘rib chiqilmagan so‘rovni bekor qiladi. */
export async function cancelJoinRequest(session: JWTPayload, id: string) {
  const req = await prisma.groupJoinRequest.findFirst({ where: { id, status: "PENDING" } });
  if (!req) throw new JoinRequestError("Kutilayotgan so‘rov topilmadi", 404);
  if (req.requestedById !== session.userId && !(await isFullOwner(session.userId, session.role))) throw new JoinRequestError("Faqat so‘rov yuborgan xodim bekor qiladi", 403);
  await prisma.groupJoinRequest.update({ where: { id }, data: { status: "CANCELLED", decidedById: session.userId, decidedAt: new Date() } });
}

/** Ro‘yxat: ustoz — o‘z guruhlari; operator/cheklangan xodim — o‘zi yuborganlar; super admin — hammasi. */
export async function listJoinRequests(session: JWTPayload, status?: string) {
  const full = await isFullOwner(session.userId, session.role);
  const where = {
    ...(status && ["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(status) ? { status: status as "PENDING" } : {}),
    ...(session.role === "TEACHER"
      ? { groupId: { in: (await prisma.group.findMany({ where: { teacher: { userId: session.userId } }, select: { id: true } })).map((g) => g.id) } }
      : full
        ? {}
        : { requestedById: session.userId }),
  };
  const rows = await prisma.groupJoinRequest.findMany({ where, orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 200 });
  const [groups, students, users] = await Promise.all([
    prisma.group.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.groupId))] } }, select: { id: true, name: true, maxStudents: true, _count: { select: { students: { where: { isActive: true } } } } } }),
    prisma.student.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.studentId))] } },
      select: { id: true, parentPhone: true, user: { select: { firstName: true, lastName: true, phone: true } }, payments: { where: { status: { in: ["SUCCESS", "PARTIAL"] } }, orderBy: { createdAt: "desc" }, take: 1, select: { amount: true, createdAt: true } } },
    }),
    prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => [r.requestedById, r.decidedById].filter((x): x is string => !!x)))] } }, select: { id: true, firstName: true, lastName: true } }),
  ]);
  const g = new Map(groups.map((x) => [x.id, x]));
  const s = new Map(students.map((x) => [x.id, x]));
  const u = new Map(users.map((x) => [x.id, x]));
  return rows.map((r) => {
    const st = s.get(r.studentId);
    const gr = g.get(r.groupId);
    return {
      id: r.id,
      status: r.status,
      note: r.note,
      reason: r.reason,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
      group: gr ? { id: gr.id, name: gr.name, seats: `${gr._count.students}/${gr.maxStudents}` } : null,
      student: st ? { id: st.id, name: fullName(st.user), phone: st.user.phone, lastPayment: st.payments[0] ?? null } : null,
      requestedBy: fullName(u.get(r.requestedById)),
      decidedBy: r.decidedById ? fullName(u.get(r.decidedById)) : null,
      canDecide: session.role === "TEACHER" || full,
    };
  });
}
