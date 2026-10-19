import { PrismaClient, DayOfWeek, AttendanceStatus, SubscriptionStatus, PaymentStatus, PaymentProvider, MessageType } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("🚀 Syncing mobile database data...");

  // Find user and student Alisher Karimov
  const user = await prisma.user.findFirst({
    where: { phone: "+998951001001" },
  });

  if (!user) {
    console.error("Student user not found!");
    return;
  }

  const student = await prisma.student.findFirst({
    where: { userId: user.id },
  });

  if (!student) {
    console.error("Student record not found!");
    return;
  }

  // Find teacher Sherzod Normatov
  const teacherUser = await prisma.user.findFirst({
    where: { phone: "+998931234567" },
  });

  const teacher = await prisma.teacher.findFirst({
    where: { userId: teacherUser?.id },
  });

  if (!teacher) {
    console.error("Teacher record not found!");
    return;
  }

  // Find or create Course
  const course = await prisma.course.findFirst({
    where: { id: "course-english-a1" },
  });

  if (!course) {
    console.error("Course not found!");
    return;
  }

  // Find or update Group
  const group = await prisma.group.findFirst({
    where: { id: "group-eng-a1-1" },
  });

  if (!group) {
    console.error("Group not found!");
    return;
  }

  // 1. Ensure active subscription
  const now = new Date();
  const thirtyDaysLater = new Date(now.getTime() + 28 * 24 * 60 * 60 * 1000);
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

  await prisma.subscription.deleteMany({
    where: { studentId: student.id },
  });

  const subscription = await prisma.subscription.create({
    data: {
      studentId: student.id,
      courseId: course.id,
      startDate: twoDaysAgo,
      endDate: thirtyDaysLater,
      status: SubscriptionStatus.ACTIVE,
    },
  });
  console.log("✅ Faol abonement yaratildi:", subscription.id);

  // 2. Ensure Payment record
  await prisma.payment.deleteMany({
    where: { studentId: student.id },
  });

  await prisma.payment.create({
    data: {
      studentId: student.id,
      courseId: course.id,
      amount: course.price,
      provider: PaymentProvider.CLICK,
      status: PaymentStatus.SUCCESS,
      transactionId: "TRX-ALIF-" + Math.floor(100000 + Math.random() * 900000),
      paidAt: twoDaysAgo,
      note: "1 oylik kurs uchun to'lov",
    },
  });
  console.log("✅ To'lov yozuvi kiritildi");

  // 3. Ensure Schedule records
  await prisma.schedule.deleteMany({
    where: { groupId: group.id },
  });

  await prisma.schedule.createMany({
    data: [
      { groupId: group.id, dayOfWeek: DayOfWeek.MONDAY, startTime: "18:00", endTime: "19:30" },
      { groupId: group.id, dayOfWeek: DayOfWeek.WEDNESDAY, startTime: "18:00", endTime: "19:30" },
      { groupId: group.id, dayOfWeek: DayOfWeek.FRIDAY, startTime: "18:00", endTime: "19:30" },
    ],
  });
  console.log("✅ Dars jadvali kiritildi");

  // 4. Ensure VideoRoom with LiveKit room ENG-IELTS-INTENSIVE
  await prisma.videoRoom.deleteMany({
    where: { livekitRoom: "ENG-IELTS-INTENSIVE" },
  });

  const videoRoom = await prisma.videoRoom.create({
    data: {
      groupId: group.id,
      teacherId: teacher.id,
      livekitRoom: "ENG-IELTS-INTENSIVE",
      startedAt: now,
    },
  });
  console.log("✅ Faol VideoRoom yaratildi:", videoRoom.livekitRoom);

  // 5. Ensure Lessons
  await prisma.lesson.deleteMany({
    where: { groupId: group.id },
  });

  const pastDate1 = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const pastDate2 = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
  const pastDate3 = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const futureDate1 = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  const futureDate2 = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);

  const l1 = await prisma.lesson.create({
    data: {
      groupId: group.id,
      teacherId: teacher.id,
      date: pastDate1,
      topic: "Introduction & Basic Grammar Rules",
      notes: "Alifbo, tovushlar va asosiy qoidalar",
    },
  });

  const l2 = await prisma.lesson.create({
    data: {
      groupId: group.id,
      teacherId: teacher.id,
      date: pastDate2,
      topic: "Present Simple & Daily Routines",
      notes: "Kunlik tartib bo'yicha suhbat",
    },
  });

  const l3 = await prisma.lesson.create({
    data: {
      groupId: group.id,
      teacherId: teacher.id,
      date: pastDate3,
      topic: "Past Simple & Regular/Irregular Verbs",
      notes: "O'tgan zamon fe'llari",
    },
  });

  // Current today's lesson (LIVE)
  const lToday = await prisma.lesson.create({
    data: {
      groupId: group.id,
      teacherId: teacher.id,
      date: now,
      topic: "IELTS Intensive Speaking & Live Discussion",
      notes: "Jonli muloqot va audio-video tahlil",
    },
  });

  const lFuture1 = await prisma.lesson.create({
    data: {
      groupId: group.id,
      teacherId: teacher.id,
      date: futureDate1,
      topic: "Present Perfect Tense in Context",
      notes: "45-betdagi mashqlarni bajarish",
    },
  });

  const lFuture2 = await prisma.lesson.create({
    data: {
      groupId: group.id,
      teacherId: teacher.id,
      date: futureDate2,
      topic: "Vocabulary Expansion: Business & Work",
      notes: "Yangi so'zlar lug'ati",
    },
  });
  console.log("✅ Darslar yaratildi");

  // 6. Attendances
  await prisma.attendance.createMany({
    data: [
      { lessonId: l1.id, studentId: student.id, status: AttendanceStatus.PRESENT, note: "O'z vaqtida qatnashdi" },
      { lessonId: l2.id, studentId: student.id, status: AttendanceStatus.PRESENT, note: "Faol ishtirok etdi" },
      { lessonId: l3.id, studentId: student.id, status: AttendanceStatus.PRESENT, note: "Uyga vazifa to'liq" },
      { lessonId: lToday.id, studentId: student.id, status: AttendanceStatus.PRESENT, note: "Jonli darsda qatnashmoqda" },
    ],
  });
  console.log("✅ Davomat yozuvlari kiritildi");

  // 7. Grades
  await prisma.grade.createMany({
    data: [
      { lessonId: l1.id, studentId: student.id, teacherId: teacherUser!.id, grade: 5, comment: "Darsga a'lo darajada tayyorlangan" },
      { lessonId: l2.id, studentId: student.id, teacherId: teacherUser!.id, grade: 5, comment: "Mavzuni juda yaxshi tushundi" },
      { lessonId: l3.id, studentId: student.id, teacherId: teacherUser!.id, grade: 4, comment: "Yaxshi natija, noto'g'ri fe'llarni takrorlash kerak" },
      { lessonId: lToday.id, studentId: student.id, teacherId: teacherUser!.id, grade: 5, comment: "Jonli darsdagi a'lo nutq uchun" },
    ],
  });
  console.log("✅ Baholar kiritildi");

  // 8. Chat Room & Messages
  let chatRoom = await prisma.chatRoom.findUnique({
    where: { groupId: group.id },
  });

  if (!chatRoom) {
    chatRoom = await prisma.chatRoom.create({
      data: { groupId: group.id },
    });
  }

  // Ensure members
  await prisma.chatMember.upsert({
    where: { chatRoomId_userId: { chatRoomId: chatRoom.id, userId: teacherUser!.id } },
    update: {},
    create: { chatRoomId: chatRoom.id, userId: teacherUser!.id },
  });

  await prisma.chatMember.upsert({
    where: { chatRoomId_userId: { chatRoomId: chatRoom.id, userId: user.id } },
    update: {},
    create: { chatRoomId: chatRoom.id, userId: user.id },
  });

  // Seed sample messages
  await prisma.message.deleteMany({
    where: { chatRoomId: chatRoom.id },
  });

  await prisma.message.createMany({
    data: [
      {
        chatRoomId: chatRoom.id,
        senderId: teacherUser!.id,
        content: "Assalomu alaykum o'quvchilar! Bugungi jonli efirimiz boshlandi. Darsga qo'shiling! 🎥",
        type: MessageType.TEXT,
      },
      {
        chatRoomId: chatRoom.id,
        senderId: user.id,
        content: "Assalomu alaykum ustoz! Men ulandim, ovoz va video juda yaxshi ko'rinyapti! 👍",
        type: MessageType.TEXT,
      },
    ],
  });
  console.log("✅ Chat xabarlari kiritildi");

  console.log("🎉 Mobile database sync muvaffaqiyatli yakunlandi!");
}

main()
  .catch((e) => {
    console.error("Xatolik:", e);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
