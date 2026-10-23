/**
 * App Store / Google Play tekshiruvchilari uchun demo o'quvchi hisobi.
 *   DEMO_PASSWORD=<kamida 8 belgi> npm run db:seed-demo
 * Ixtiyoriy: DEMO_PHONE (standart +998990000001), DEMO_GROUP_ID (aks holda birinchi faol guruh).
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error("DEMO_PASSWORD (kamida 8 belgi) ko'rsatilishi shart");
  }
  const phone = process.env.DEMO_PHONE || "+998990000001";

  const group = process.env.DEMO_GROUP_ID
    ? await prisma.group.findUnique({ where: { id: process.env.DEMO_GROUP_ID } })
    : await prisma.group.findFirst({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" } });
  if (!group) throw new Error("Demo hisobni biriktirish uchun faol guruh topilmadi");

  const user = await prisma.user.upsert({
    where: { centerId_phone: { centerId: "default", phone } },
    update: { password: await bcrypt.hash(password, 12), isActive: true, role: "STUDENT" },
    create: {
      centerId: "default",
      phone,
      password: await bcrypt.hash(password, 12),
      firstName: "Demo",
      lastName: "O'quvchi",
      role: "STUDENT",
      isActive: true,
    },
  });

  const student = await prisma.student.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id },
  });

  await prisma.groupStudent.upsert({
    where: { groupId_studentId: { groupId: group.id, studentId: student.id } },
    update: { isActive: true, leftAt: null },
    create: { groupId: group.id, studentId: student.id },
  });

  const until = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
  const sub = await prisma.subscription.findFirst({
    where: { studentId: student.id, courseId: group.courseId, status: "ACTIVE" },
  });
  if (sub) {
    await prisma.subscription.update({ where: { id: sub.id }, data: { endDate: until } });
  } else {
    await prisma.subscription.create({
      data: { studentId: student.id, courseId: group.courseId, startDate: new Date(), endDate: until },
    });
  }

  console.log(`Demo hisob tayyor: ${phone} (guruh: ${group.name}). Parolni do'kon formasiga kiriting.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
