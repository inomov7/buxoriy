/**
 * Turli markazlardagi bir xil nomli guruhlar LiveKit'da alohida xonaga tushishini tekshiradi
 * (server shart emas, lokal baza kerak).
 *   npx tsx scripts/livekit-isolation-smoke.ts
 *
 * Vaqtinchalik ikkinchi markaz, ikkala markazda bir xil nomli guruh, o'quvchilar va efirlar
 * yaratadi, mehmon va mobil token API'laridan token olib, ichidagi LiveKit xonasini solishtiradi,
 * oxirida hamma narsani o'chiradi. LiveKit kalitlari haqiqiy bo'lishi shart emas.
 */
import "dotenv/config";
import { decodeJwt } from "jose";
import { NextRequest } from "next/server";

process.env.LIVEKIT_API_KEY ||= "smoke-key";
process.env.LIVEKIT_API_SECRET ||= "smoke-secret-smoke-secret-smoke-secret";
process.env.NEXT_PUBLIC_LIVEKIT_URL ||= "wss://smoke.livekit.test";

const BASE = "http://localhost/api/v1";
let failures = 0;

function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "✔" : "✘"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}

/** Token ichidagi LiveKit xonasi (grant). */
function grantRoom(token: string | null | undefined): string | null {
  if (!token) return null;
  const video = decodeJwt(token).video as { room?: string } | undefined;
  return video?.room ?? null;
}

async function main() {
  const { systemPrisma: db } = await import("../src/lib/db");
  const { liveGuestKey } = await import("../src/lib/live-guest");
  const { liveKitRoomName, DEFAULT_CENTER_ID } = await import("../src/lib/tenant");
  const guestRoute = await import("../src/app/api/v1/livekit/token/route");

  const tag = `lk-smoke-${Date.now()}`;
  const groupName = `${tag} Matematika - 1-guruh`;
  const centerB = await db.center.create({ data: { name: tag, code: tag } });
  const centers = [DEFAULT_CENTER_ID, centerB.id];
  const created: { userIds: string[]; courseIds: string[]; subjectIds: string[] } = {
    userIds: [],
    courseIds: [],
    subjectIds: [],
  };

  try {
    const setup = [];
    for (const [i, centerId] of centers.entries()) {
      const phone = (n: number) => `+99890${String(Date.now() + i * 10 + n).slice(-7)}`;
      const subject = await db.subject.create({ data: { name: `${tag}-${i}` } });
      const course = await db.course.create({ data: { name: `${tag}-${i}`, price: 1, subjectId: subject.id, centerId } });
      const teacherUser = await db.user.create({
        data: { phone: phone(1), password: "-", firstName: "Ustoz", lastName: `${i}`, role: "TEACHER", centerId, teacher: { create: {} } },
        include: { teacher: true },
      });
      const studentUser = await db.user.create({
        data: { phone: phone(2), password: "-", firstName: "O'quvchi", lastName: `${i}`, role: "STUDENT", centerId, student: { create: {} } },
        include: { student: true },
      });
      created.subjectIds.push(subject.id);
      created.courseIds.push(course.id);
      created.userIds.push(teacherUser.id, studentUser.id);
      const group = await db.group.create({
        data: { name: groupName, courseId: course.id, teacherId: teacherUser.teacher!.id, startDate: new Date() },
      });
      await db.groupStudent.create({ data: { groupId: group.id, studentId: studentUser.student!.id } });
      const videoRoom = await db.videoRoom.create({
        data: { livekitRoom: groupName, groupId: group.id, teacherId: teacherUser.teacher!.id, centerId, lastSeenAt: new Date() },
      });
      setup.push({ centerId, videoRoom });
    }
    const [a, b] = setup;

    // Ikkala markaz bir vaqtda efirda — LiveKit xonalari farq qilishi kerak
    const physA = liveKitRoomName(groupName, a.centerId);
    const physB = liveKitRoomName(groupName, b.centerId);
    check("bir xil nomli guruhlar — turli LiveKit xonalari", physA !== physB, { physA, physB });
    check("mavjud markaz xonasi nomi o'zgarmagan (efirdagi xonalar uziladi emas)", physA === groupName, physA);

    // Mehmon: har biri o'z markazi efiriga, faqat o'z kaliti bilan
    const guest = async (key: string | null) => {
      const url = new URL(`${BASE}/livekit/token`);
      url.searchParams.set("room", groupName);
      url.searchParams.set("username", "Mehmon");
      if (key) url.searchParams.set("key", key);
      const res = await guestRoute.GET(new NextRequest(url));
      return { status: res.status, body: await res.json() };
    };
    for (const side of [a, b]) {
      const r = await guest(liveGuestKey(side.videoRoom.id));
      const expected = liveKitRoomName(groupName, side.centerId);
      check(`mehmon (${side.centerId}) o'z markazi xonasiga`, r.status === 200 && grantRoom(r.body.token) === expected, {
        status: r.status,
        room: grantRoom(r.body.token),
        expected,
      });
    }
    const noKey = await guest(null);
    check("kalitsiz mehmon rad etiladi", noKey.status === 403, noKey);
    const badKey = await guest("x".repeat(32));
    check("noto'g'ri kalitli mehmon rad etiladi", badKey.status === 403, badKey);

    // Mavjud markazdagi "<boshqaMarkazId>__X" nomli guruh boshqa markaz xonasiga tushmasligi kerak
    const spoof = liveKitRoomName(`${b.centerId}__${groupName}`, DEFAULT_CENTER_ID);
    check("'<markazId>__X' nomli guruh boshqa markaz xonasini egallamaydi", spoof !== physB, spoof);
  } finally {
    await db.videoRoom.deleteMany({ where: { livekitRoom: groupName } });
    await db.groupStudent.deleteMany({ where: { group: { name: groupName } } });
    await db.group.deleteMany({ where: { name: groupName } });
    await db.user.deleteMany({ where: { id: { in: created.userIds } } });
    await db.course.deleteMany({ where: { id: { in: created.courseIds } } });
    await db.subject.deleteMany({ where: { id: { in: created.subjectIds } } });
    await db.center.delete({ where: { id: centerB.id } });
    await db.$disconnect();
  }

  console.log(failures ? `\n${failures} ta tekshiruv muvaffaqiyatsiz` : "\nHammasi joyida");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
