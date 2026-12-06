import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { authorize } from "@/lib/api-auth";
import { audit } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { generatePassword } from "@/lib/passwords";
import { normalizeUzPhone, sendSms, smsStatusLabel } from "@/lib/sms";
import { getCenterSettings } from "@/lib/center";
import { reset as resetLimit } from "@/lib/rate-limit";
import { revokeUserSessions } from "@/lib/sessions";
import { APP_NOT_CONNECTED_CODE, APP_NOT_CONNECTED_TEXT, isAppAccountAction } from "@/lib/app-status";

type Params = { params: Promise<{ id: string }> };

async function findStudent(id: string) {
  return prisma.student.findUnique({
    where: { id },
    include: { user: true },
  });
}

/**
 * GET — o'quvchi hisobi: login, oxirgi kirish, holat, qurilmalar va
 * login ma'lumotlari bo'yicha so'nggi SMS'lar.
 * Parolning o'zi ko'rsatilmaydi: u faqat xesh ko'rinishida saqlanadi.
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const { error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;

  const student = await findStudent(id);
  if (!student) return NextResponse.json({ error: "O'quvchi topilmadi" }, { status: 404 });

  const phoneDigits = normalizeUzPhone(student.user.phone);
  const [smsHistory, accountEvents] = await Promise.all([
    phoneDigits
      ? prisma.smsLog.findMany({
          where: { phone: `+${phoneDigits}`, purpose: { in: ["credentials", "password_reset", "login_info"] } },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { id: true, purpose: true, status: true, createdAt: true, error: true },
        })
      : Promise.resolve([]),
    prisma.auditLog.findMany({
      where: {
        entityId: student.user.id,
        action: { in: ["LOGIN", "PASSWORD_RESET", "PASSWORD_CHANGE", "STUDENT_PASSWORD_RESET", "STUDENT_LOGOUT_ALL", "STUDENT_BLOCK", "STUDENT_UNBLOCK"] },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, action: true, createdAt: true, userAgent: true },
    }),
  ]);

  return NextResponse.json({
    id: student.id,
    userId: student.user.id,
    firstName: student.user.firstName,
    lastName: student.user.lastName,
    login: student.user.phone,
    isActive: student.user.isActive,
    lastLoginAt: student.user.lastLoginAt?.toISOString() ?? null,
    createdAt: student.user.createdAt.toISOString(),
    notes: student.notes,
    birthDate: student.birthDate ? student.birthDate.toISOString().slice(0, 10) : null,
    smsHistory: smsHistory.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
    events: accountEvents.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
  });
}

/**
 * PATCH — hisob bilan amallar:
 *  reset_password  — yangi parol yaratadi (bir marta ko'rsatiladi), barcha qurilmalardan chiqaradi, ixtiyoriy SMS
 *  send_login      — loginni va parolni tiklash yo'lini SMS qiladi (parolsiz)
 *  logout_all      — barcha qurilmalardagi sessiyalarni yopadi
 *  set_active      — bloklash / faollashtirish
 *  update          — ism, familiya, telefon (login), izoh
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { session, error } = await authorize(["OWNER"]);
  if (error) return error;
  const { id } = await params;

  const student = await findStudent(id);
  if (!student) return NextResponse.json({ error: "O'quvchi topilmadi" }, { status: 404 });
  const user = student.user;

  const body = await req.json().catch(() => ({}));
  const action = typeof body.action === "string" ? body.action : "";
  // Login/parol faqat mobil ilovaga kirish uchun — ilova ulanmaguncha bu amallar yopiq
  if (isAppAccountAction(action)) {
    return NextResponse.json({ error: APP_NOT_CONNECTED_TEXT, code: APP_NOT_CONNECTED_CODE }, { status: 503 });
  }

  switch (action) {
    case "reset_password": {
      const password = generatePassword();
      await prisma.user.update({
        where: { id: user.id },
        data: { password: await hashPassword(password), sessionVersion: { increment: 1 } },
      });
      resetLimit(`login:phone:${user.phone}`);
      await revokeUserSessions(user.id, "password", session.userId);
      await audit(session.userId, "STUDENT_PASSWORD_RESET", "User", user.id, {
        newValue: { by: "admin", sms: body.sendSms === true },
      });

      let sms: string | null = null;
      if (body.sendSms === true) {
        const { centerName } = await getCenterSettings();
        const result = await sendSms(
          user.phone,
          `${centerName}: hisobingiz paroli yangilandi.\nLogin: ${user.phone}\nParol: ${password}\nIlovaga shu ma'lumotlar bilan kiring.`,
          { purpose: "password_reset", sentById: session.userId }
        );
        sms = smsStatusLabel(result.status);
      }
      return NextResponse.json({ success: true, login: user.phone, password, sms });
    }

    case "send_login": {
      const { centerName } = await getCenterSettings();
      const result = await sendSms(
        user.phone,
        `${centerName}: ilovaga kirish uchun login: ${user.phone}\nParolni unutgan bo'lsangiz, ilovada "Parolni unutdingizmi?" tugmasini bosing.`,
        { purpose: "login_info", sentById: session.userId }
      );
      await audit(session.userId, "SMS_SEND", "User", user.id, { newValue: { purpose: "login_info", status: result.status } });
      return NextResponse.json({ success: result.status === "SENT", sms: smsStatusLabel(result.status), error: result.error });
    }

    case "logout_all": {
      await prisma.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } });
      await revokeUserSessions(user.id, "admin", session.userId);
      await audit(session.userId, "STUDENT_LOGOUT_ALL", "User", user.id);
      return NextResponse.json({ success: true });
    }

    case "set_active": {
      const isActive = body.isActive === true;
      await prisma.user.update({
        where: { id: user.id },
        data: { isActive, ...(isActive ? {} : { sessionVersion: { increment: 1 } }) },
      });
      if (!isActive) await revokeUserSessions(user.id, "blocked", session.userId);
      await audit(session.userId, isActive ? "STUDENT_UNBLOCK" : "STUDENT_BLOCK", "User", user.id);
      return NextResponse.json({ success: true, isActive });
    }

    case "update": {
      const firstName = typeof body.firstName === "string" ? body.firstName.trim().slice(0, 60) : user.firstName;
      const lastName = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 60) : user.lastName;
      const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1000) : student.notes;
      if (!firstName) return NextResponse.json({ error: "Ism bo'sh bo'lmasligi kerak" }, { status: 400 });
      // Tug‘ilgan sana (YYYY-MM-DD, bo‘sh — o‘chirish): tabrik uchun
      let birthDate = student.birthDate;
      if (body.birthDate === "" || body.birthDate === null) birthDate = null;
      else if (typeof body.birthDate === "string") {
        const m = body.birthDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const d = m ? new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`) : null;
        if (!d || Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1940 || d.getTime() > Date.now() || d.toISOString().slice(0, 10) !== body.birthDate) {
          return NextResponse.json({ error: "Tug‘ilgan sana noto‘g‘ri" }, { status: 400 });
        }
        birthDate = d;
      }

      let phone = user.phone;
      if (typeof body.phone === "string" && body.phone.trim()) {
        const digits = normalizeUzPhone(body.phone);
        if (!digits) return NextResponse.json({ error: "Telefon raqam noto'g'ri (+998 XX XXX XX XX)" }, { status: 400 });
        phone = `+${digits}`;
        if (phone !== user.phone) {
          const taken = await prisma.user.findFirst({ where: { phone, NOT: { id: user.id } }, select: { id: true } });
          if (taken) return NextResponse.json({ error: "Bu raqam boshqa hisobga biriktirilgan" }, { status: 409 });
        }
      }

      const phoneChanged = phone !== user.phone;
      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          // Login o'zgarsa eski sessiyalar ham yopiladi
          data: { firstName, lastName, phone, ...(phoneChanged ? { sessionVersion: { increment: 1 } } : {}) },
        }),
        prisma.student.update({ where: { id: student.id }, data: { notes, birthDate } }),
      ]);
      if (phoneChanged) await revokeUserSessions(user.id, "admin", session.userId);
      await audit(session.userId, "STUDENT_UPDATE", "Student", student.id, {
        oldValue: { firstName: user.firstName, lastName: user.lastName, phone: user.phone },
        newValue: { firstName, lastName, phone },
      });
      return NextResponse.json({ success: true, login: phone });
    }

    default:
      return NextResponse.json({ error: "Noma'lum amal" }, { status: 400 });
  }
}
