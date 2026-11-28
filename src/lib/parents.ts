import { randomInt } from "crypto";
import { prisma, systemPrisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { normalizeUzPhone } from "@/lib/creator";

/**
 * Ota-ona kabineti: ota-ona telefon raqami bilan ilovaga kiradi (User.role = PARENT) va
 * farzandlarining davomati, baholari, to‘lovlari va oylik hisobotini ko‘radi.
 */

export const newParentPassword = () => String(randomInt(100000, 1_000_000));

/**
 * O‘quvchiga ota-ona biriktiradi: ota-ona hisobi (shu markazda, shu raqam) bo‘lmasa yaratiladi.
 * Joriy markaz konteksti ichida chaqiriladi (centerId avtomatik qo‘yiladi).
 * Yangi hisob yaratilsa yoki `resetPassword` bo‘lsa — vaqtinchalik parol qaytariladi (bir marta ko‘rsatish uchun).
 */
export async function ensureParentAccount(
  studentId: string,
  opts: { phone: string; name?: string | null; resetPassword?: boolean }
): Promise<{ userId: string; phone: string; password: string | null; created: boolean } | { error: string }> {
  const phone = normalizeUzPhone(opts.phone);
  if (!phone) return { error: "Ota-ona telefon raqami noto‘g‘ri" };
  const student = await prisma.student.findFirst({ where: { id: studentId }, select: { id: true, user: { select: { phone: true } } } });
  if (!student) return { error: "O‘quvchi topilmadi" };
  if (student.user.phone === phone) return { error: "Ota-ona raqami o‘quvchining o‘z raqamidan farq qilishi kerak" };

  const [firstName, ...rest] = (opts.name?.trim() || "Ota-ona").split(/\s+/);
  let parent = await prisma.user.findFirst({ where: { phone, role: "PARENT" } });
  const other = parent ? null : await prisma.user.findFirst({ where: { phone }, select: { role: true } });
  if (other) return { error: "Bu raqam markazda boshqa rol (xodim yoki o‘quvchi) uchun band" };

  let password: string | null = null;
  let created = false;
  if (!parent) {
    password = newParentPassword();
    parent = await prisma.user.create({
      data: { phone, firstName, lastName: rest.join(" "), role: "PARENT", password: await hashPassword(password) },
    });
    created = true;
  } else if (opts.resetPassword) {
    password = newParentPassword();
    await prisma.user.update({
      where: { id: parent.id },
      data: { password: await hashPassword(password), sessionVersion: { increment: 1 }, isActive: true },
    });
  }
  await prisma.parentLink.upsert({
    where: { parentUserId_studentId: { parentUserId: parent.id, studentId: student.id } },
    create: { parentUserId: parent.id, studentId: student.id },
    update: {},
  });
  await prisma.student.update({ where: { id: student.id }, data: { parentPhone: phone, parentName: opts.name?.trim() || null } });
  return { userId: parent.id, phone, password, created };
}

/** O‘quvchilarning ota-ona hisoblari (studentId → userId[]) — eslatmalar uchun, markazlar bo‘ylab. */
export async function parentUsersOf(studentIds: string[]) {
  const links = await systemPrisma.parentLink.findMany({
    where: { studentId: { in: studentIds }, parent: { isActive: true } },
    select: { studentId: true, parentUserId: true },
  });
  const map = new Map<string, string[]>();
  for (const l of links) map.set(l.studentId, [...(map.get(l.studentId) ?? []), l.parentUserId]);
  return map;
}
