import { NextRequest } from "next/server";
import { verifyToken, JWTPayload } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isSessionActive } from "@/lib/sessions";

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

  return student;
}
