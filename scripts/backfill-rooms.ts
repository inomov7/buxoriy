/**
 * Bir martalik ko‘chirish: guruhlardagi eski matnli xona nomlaridan ("201-xona") har markaz uchun xona yozuvi
 * yaratib, guruhga bog‘laydi (shundan keyin jadval to‘qnashuvlari xona bo‘yicha tekshiriladi).
 * Qayta ishga tushirish xavfsiz. Ishga tushirish: npx tsx --env-file=.env scripts/backfill-rooms.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const groups = await prisma.group.findMany({
    where: { roomId: null, room: { not: null } },
    select: { id: true, room: true, maxStudents: true, course: { select: { centerId: true } } },
  });
  let created = 0;
  let linked = 0;
  for (const g of groups) {
    const name = g.room?.trim();
    if (!name) continue;
    const centerId = g.course.centerId;
    let room = await prisma.room.findFirst({ where: { centerId, name } });
    if (!room) {
      room = await prisma.room.create({ data: { centerId, name, capacity: Math.max(g.maxStudents, 10) } });
      created++;
    }
    await prisma.group.update({ where: { id: g.id }, data: { roomId: room.id } });
    linked++;
  }
  console.log(`Xonalar: ${created} ta yaratildi, ${linked} ta guruh bog‘landi`);
}

main().finally(() => prisma.$disconnect());
