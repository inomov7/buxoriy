import { NextRequest } from "next/server";
import { verifyToken, JWTPayload } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isSessionActive } from "@/lib/sessions";
import { isCenterActive } from "@/lib/api-auth";

export async function getMobileStudent(req: NextRequest) {
  let token: string | null = null;

  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  }
  // Token URL'da (?token=) qabul qilinmaydi — u loglarga va tarixga tushadi

  if (!token) return null;

  const payload: JWTPayload | null = await verifyToken(token);
  if (!payload || !payload.userId || payload.role !== "student") return null;
  // Administrator yoki operator bu qurilma sessiyasini tugatgan bo'lsa
  if (!(await isSessionActive(payload))) return null;

  const student = await prisma.student.findFirst({
    // Bloklangan / o'chirilgan hisob tokeni ishlamasligi kerak
    where: { userId: payload.userId, user: { isActive: true } },
    include: {
      user: true,
      groupStudents: {
        where: { isActive: true },
        include: {
          group: {
            include: {
              course: true,
              teacher: { include: { user: true } },
              schedules: true,
              videoRooms: {
                orderBy: { startedAt: "desc" },
                take: 1,
              },
            },
          },
        },
      },
    },
  });

  // Admin parolni tiklagan yoki "barcha qurilmalardan chiqarish" bosgan bo'lsa — eski token ishlamaydi
  if (student && (payload.sv ?? 0) !== student.user.sessionVersion) return null;
  // Markaz to‘xtatilgan bo‘lsa — o‘quvchilar ham kira olmaydi
  if (student && !(await isCenterActive(student.user.centerId))) return null;

  return student;
}

export type MobileRole = "student" | "parent";

/**
 * Ilova hisobi (o‘quvchi yoki ota-ona): umumiy yo‘llar uchun — profil, push token, bildirishnomalar, parol.
 * Token, sessiya, hisob faolligi va markaz holati tekshiriladi.
 */
export async function getMobileAccount(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload?.userId || (payload.role !== "student" && payload.role !== "parent")) return null;
  if (!(await isSessionActive(payload))) return null;
  const user = await prisma.user.findFirst({ where: { id: payload.userId, isActive: true } });
  if (!user || (payload.sv ?? 0) !== user.sessionVersion) return null;
  if (!(await isCenterActive(user.centerId))) return null;
  return { userId: user.id, role: payload.role as MobileRole, user };
}

/** Ota-ona hisobi va uning farzandlari (ParentLink). */
export async function getMobileParent(req: NextRequest) {
  const account = await getMobileAccount(req);
  if (!account || account.role !== "parent") return null;
  const links = await prisma.parentLink.findMany({
    where: { parentUserId: account.userId, student: { user: { isActive: true } } },
    select: { studentId: true },
  });
  return { ...account, studentIds: links.map((l) => l.studentId) };
}
