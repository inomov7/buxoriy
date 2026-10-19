import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { audit } from "@/lib/audit";

/**
 * O'quvchi hisobini o'chirish (App Store / Google Play talabi).
 * Shaxsiy ma'lumotlar (ism, telefon, rasm, qurilmalar, bildirishnomalar) o'chiriladi.
 * To'lovlar, davomat va baholar markaz hisobi uchun anonim holda qoladi.
 */
export async function deleteStudentAccount(userId: string, via: "app" | "web") {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { student: true } });
  if (!user || user.role !== "STUDENT") throw new Error("O'quvchi hisobi topilmadi");

  await audit(userId, "ACCOUNT_DELETE", "User", userId, { newValue: { via } });

  await prisma.$transaction([
    prisma.deviceToken.deleteMany({ where: { userId } }),
    prisma.notification.deleteMany({ where: { userId } }),
    prisma.passwordReset.deleteMany({ where: { userId } }),
    ...(user.student
      ? [
          prisma.groupStudent.updateMany({
            where: { studentId: user.student.id, isActive: true },
            data: { isActive: false, leftAt: new Date() },
          }),
        ]
      : []),
    prisma.user.update({
      where: { id: userId },
      data: {
        firstName: "O'chirilgan",
        lastName: "foydalanuvchi",
        phone: `deleted-${userId}`,
        avatar: null,
        isActive: false,
        password: await hashPassword(randomBytes(24).toString("hex")),
      },
    }),
  ]);
}
