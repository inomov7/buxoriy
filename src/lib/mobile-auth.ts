import { NextRequest } from "next/server";
import { verifyToken, JWTPayload } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function getMobileStudent(req: NextRequest) {
  let token: string | null = null;

  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.substring(7);
  } else {
    // Check search params or cookie
    token = req.nextUrl.searchParams.get("token") || req.cookies.get("auth-token")?.value || null;
  }

  if (!token) return null;

  const payload: JWTPayload | null = await verifyToken(token);
  if (!payload || !payload.userId) return null;

  const student = await prisma.student.findFirst({
    where: { userId: payload.userId },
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

  return student;
}
