import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const CENTER_ID = "default";

async function main() {
  console.log("🌱 Seeding database...");

  // Parol: lokal sinovda standart; production'da SEED_PASSWORD (kamida 10 belgi) majburiy —
  // aks holda Creator va super admin hamma biladigan parol bilan yaratilib qolardi.
  const DEV_PASSWORD = "123456";
  const isProd = process.env.NODE_ENV === "production";
  const seedPassword = process.env.SEED_PASSWORD?.trim() || (isProd ? "" : DEV_PASSWORD);
  if (isProd && (seedPassword.length < 10 || seedPassword === DEV_PASSWORD)) {
    console.error("❌ Production'da SEED_PASSWORD (kamida 10 belgi, standart paroldan farqli) berilishi shart.");
    process.exit(1);
  }
  const hashedPassword = await bcrypt.hash(seedPassword, 12);

  // Ko‘p markazli platforma: asosiy markaz va platforma egasi (Creator)
  await prisma.center.upsert({
    where: { id: CENTER_ID },
    update: {},
    create: { id: CENTER_ID, name: "Alif Academy", code: "ALIF", plan: "PREMIUM", maxStudents: 100000, monthlyPrice: 0 },
  });
  const existingCreator = await prisma.user.findFirst({ where: { role: "CREATOR", phone: "+998900000000" } });
  if (!existingCreator) {
    await prisma.user.create({
      data: { phone: "+998900000000", password: hashedPassword, firstName: "Platforma", lastName: "Egasi", role: "CREATOR" },
    });
  }
  console.log("✅ Markaz va Creator yaratildi");

  // Create Owner
  const owner = await prisma.user.upsert({
    where: { centerId_phone: { centerId: CENTER_ID, phone: "+998901234567" } },
    update: {},
    create: {
      centerId: CENTER_ID,
      phone: "+998901234567",
      password: hashedPassword,
      firstName: "Abdulloh",
      lastName: "Karimov",
      role: "OWNER",
      isActive: true,
    },
  });
  console.log("✅ Owner yaratildi:", owner.firstName, owner.lastName);

  // Create Call Center Operators
  const operator1 = await prisma.user.upsert({
    where: { centerId_phone: { centerId: CENTER_ID, phone: "+998911234567" } },
    update: {},
    create: {
      centerId: CENTER_ID,
      phone: "+998911234567",
      password: hashedPassword,
      firstName: "Ali",
      lastName: "Valiyev",
      role: "CALL_CENTER",
      isActive: true,
    },
  });

  await prisma.callCenterOperator.upsert({
    where: { userId: operator1.id },
    update: {},
    create: { userId: operator1.id },
  });
  console.log("✅ Operator yaratildi:", operator1.firstName, operator1.lastName);

  const operator2 = await prisma.user.upsert({
    where: { centerId_phone: { centerId: CENTER_ID, phone: "+998921234567" } },
    update: {},
    create: {
      centerId: CENTER_ID,
      phone: "+998921234567",
      password: hashedPassword,
      firstName: "Malika",
      lastName: "Rahimova",
      role: "CALL_CENTER",
      isActive: true,
    },
  });

  await prisma.callCenterOperator.upsert({
    where: { userId: operator2.id },
    update: {},
    create: { userId: operator2.id },
  });
  console.log("✅ Operator yaratildi:", operator2.firstName, operator2.lastName);

  // Create Subjects
  const englishSubject = await prisma.subject.upsert({
    where: { centerId_name: { centerId: CENTER_ID, name: "Ingliz tili" } },
    update: {},
    create: { centerId: CENTER_ID, name: "Ingliz tili" },
  });

  const mathSubject = await prisma.subject.upsert({
    where: { centerId_name: { centerId: CENTER_ID, name: "Matematika" } },
    update: {},
    create: { centerId: CENTER_ID, name: "Matematika" },
  });

  const itSubject = await prisma.subject.upsert({
    where: { centerId_name: { centerId: CENTER_ID, name: "IT/Dasturlash" } },
    update: {},
    create: { centerId: CENTER_ID, name: "IT/Dasturlash" },
  });

  const arabSubject = await prisma.subject.upsert({
    where: { centerId_name: { centerId: CENTER_ID, name: "Arab tili" } },
    update: {},
    create: { centerId: CENTER_ID, name: "Arab tili" },
  });
  console.log("✅ Fanlar yaratildi");

  // Create Courses
  const englishCourseA1 = await prisma.course.upsert({
    where: { id: "course-english-a1" },
    update: {},
    create: {
      centerId: CENTER_ID,
      id: "course-english-a1",
      name: "Ingliz tili - A1",
      description: "Boshlang'ich daraja ingliz tili kursi",
      price: 500000,
      subscriptionDays: 30,
      subjectId: englishSubject.id,
      isActive: true,
    },
  });

  const englishCourseB1 = await prisma.course.upsert({
    where: { id: "course-english-b1" },
    update: {},
    create: {
      centerId: CENTER_ID,
      id: "course-english-b1",
      name: "Ingliz tili - B1",
      description: "O'rta daraja ingliz tili kursi",
      price: 700000,
      subscriptionDays: 30,
      subjectId: englishSubject.id,
      isActive: true,
    },
  });

  const mathCourse = await prisma.course.upsert({
    where: { id: "course-math" },
    update: {},
    create: {
      centerId: CENTER_ID,
      id: "course-math",
      name: "Matematika - Abituriyent",
      description: "Abituriyentlar uchun matematika kursi",
      price: 600000,
      subscriptionDays: 30,
      subjectId: mathSubject.id,
      isActive: true,
    },
  });

  const itCourse = await prisma.course.upsert({
    where: { id: "course-it" },
    update: {},
    create: {
      centerId: CENTER_ID,
      id: "course-it",
      name: "Web Dasturlash",
      description: "Full-stack web dasturlash kursi",
      price: 800000,
      subscriptionDays: 30,
      subjectId: itSubject.id,
      isActive: true,
    },
  });

  await prisma.course.upsert({
    where: { id: "course-arab" },
    update: {},
    create: {
      centerId: CENTER_ID,
      id: "course-arab",
      name: "Arab tili - Boshlang'ich",
      description: "Boshlang'ich daraja arab tili kursi",
      price: 450000,
      subscriptionDays: 30,
      subjectId: arabSubject.id,
      isActive: true,
    },
  });
  console.log("✅ Kurslar yaratildi");

  // Create Teachers
  const teacher1 = await prisma.user.upsert({
    where: { centerId_phone: { centerId: CENTER_ID, phone: "+998931234567" } },
    update: {},
    create: {
      centerId: CENTER_ID,
      phone: "+998931234567",
      password: hashedPassword,
      firstName: "Sherzod",
      lastName: "Normatov",
      role: "TEACHER",
      isActive: true,
    },
  });

  const teacher1Profile = await prisma.teacher.upsert({
    where: { userId: teacher1.id },
    update: {},
    create: {
      userId: teacher1.id,
      specialty: "IELTS, General English",
      bio: "8 yillik tajriba. IELTS 8.0. Cambridge CELTA sertifikati.",
    },
  });

  await prisma.teacherSubject.upsert({
    where: { teacherId_subjectId: { teacherId: teacher1Profile.id, subjectId: englishSubject.id } },
    update: {},
    create: { teacherId: teacher1Profile.id, subjectId: englishSubject.id },
  });

  const teacher2 = await prisma.user.upsert({
    where: { centerId_phone: { centerId: CENTER_ID, phone: "+998941234567" } },
    update: {},
    create: {
      centerId: CENTER_ID,
      phone: "+998941234567",
      password: hashedPassword,
      firstName: "Nodira",
      lastName: "Toshmatova",
      role: "TEACHER",
      isActive: true,
    },
  });

  const teacher2Profile = await prisma.teacher.upsert({
    where: { userId: teacher2.id },
    update: {},
    create: {
      userId: teacher2.id,
      specialty: "Matematika, Fizika",
      bio: "5 yillik tajriba. DTM bo'yicha mutaxassis.",
    },
  });

  await prisma.teacherSubject.upsert({
    where: { teacherId_subjectId: { teacherId: teacher2Profile.id, subjectId: mathSubject.id } },
    update: {},
    create: { teacherId: teacher2Profile.id, subjectId: mathSubject.id },
  });
  console.log("✅ O'qituvchilar yaratildi");

  // Create Groups
  const group1 = await prisma.group.upsert({
    where: { id: "group-eng-a1-1" },
    update: {},
    create: {
      id: "group-eng-a1-1",
      name: "Ingliz tili A1 - 1-guruh",
      courseId: englishCourseA1.id,
      teacherId: teacher1Profile.id,
      room: "201-xona",
      startDate: new Date("2024-09-01"),
      status: "ACTIVE",
      maxStudents: 20,
    },
  });

  const group2 = await prisma.group.upsert({
    where: { id: "group-eng-b1-1" },
    update: {},
    create: {
      id: "group-eng-b1-1",
      name: "Ingliz tili B1 - 1-guruh",
      courseId: englishCourseB1.id,
      teacherId: teacher1Profile.id,
      room: "203-xona",
      startDate: new Date("2024-09-01"),
      status: "ACTIVE",
      maxStudents: 15,
    },
  });

  const group3 = await prisma.group.upsert({
    where: { id: "group-math-1" },
    update: {},
    create: {
      id: "group-math-1",
      name: "Matematika - 1-guruh",
      courseId: mathCourse.id,
      teacherId: teacher2Profile.id,
      room: "301-xona",
      startDate: new Date("2024-09-01"),
      status: "ACTIVE",
      maxStudents: 25,
    },
  });

  // Create schedules
  await prisma.schedule.createMany({
    data: [
      { groupId: group1.id, dayOfWeek: "MONDAY", startTime: "09:00", endTime: "10:30" },
      { groupId: group1.id, dayOfWeek: "WEDNESDAY", startTime: "09:00", endTime: "10:30" },
      { groupId: group1.id, dayOfWeek: "FRIDAY", startTime: "09:00", endTime: "10:30" },
      { groupId: group2.id, dayOfWeek: "TUESDAY", startTime: "11:00", endTime: "12:30" },
      { groupId: group2.id, dayOfWeek: "THURSDAY", startTime: "11:00", endTime: "12:30" },
      { groupId: group2.id, dayOfWeek: "SATURDAY", startTime: "11:00", endTime: "12:30" },
      { groupId: group3.id, dayOfWeek: "MONDAY", startTime: "14:00", endTime: "15:30" },
      { groupId: group3.id, dayOfWeek: "WEDNESDAY", startTime: "14:00", endTime: "15:30" },
      { groupId: group3.id, dayOfWeek: "FRIDAY", startTime: "14:00", endTime: "15:30" },
    ],
    skipDuplicates: true,
  });
  console.log("✅ Guruhlar va jadvallar yaratildi");

  // Create some students
  const studentNames = [
    { first: "Alisher", last: "Karimov", phone: "+998951001001" },
    { first: "Nodira", last: "Rahimova", phone: "+998951001002" },
    { first: "Jasur", last: "Toshmatov", phone: "+998951001003" },
    { first: "Malika", last: "Umarova", phone: "+998951001004" },
    { first: "Sherzod", last: "Qodirov", phone: "+998951001005" },
    { first: "Dilnoza", last: "Mirzayeva", phone: "+998951001006" },
    { first: "Otabek", last: "Normatov", phone: "+998951001007" },
    { first: "Gulnora", last: "Tursunova", phone: "+998951001008" },
  ];

  for (const sn of studentNames) {
    const studentUser = await prisma.user.upsert({
      where: { centerId_phone: { centerId: CENTER_ID, phone: sn.phone } },
      update: {},
      create: {
        centerId: CENTER_ID,
        phone: sn.phone,
        password: hashedPassword,
        firstName: sn.first,
        lastName: sn.last,
        role: "STUDENT",
        isActive: true,
      },
    });

    const student = await prisma.student.upsert({
      where: { userId: studentUser.id },
      update: {},
      create: { userId: studentUser.id },
    });

    // Add to groups
    if (studentNames.indexOf(sn) < 4) {
      await prisma.groupStudent.upsert({
        where: { groupId_studentId: { groupId: group1.id, studentId: student.id } },
        update: {},
        create: { groupId: group1.id, studentId: student.id },
      });
    } else {
      await prisma.groupStudent.upsert({
        where: { groupId_studentId: { groupId: group3.id, studentId: student.id } },
        update: {},
        create: { groupId: group3.id, studentId: student.id },
      });
    }
  }
  console.log("✅ O'quvchilar yaratildi");

  // Create sample leads
  const operatorRecord = await prisma.callCenterOperator.findFirst({
    where: { userId: operator1.id },
  });

  if (operatorRecord) {
    const leadData = [
      { name: "Sardor Alimov", phone: "+998901112233", source: "INSTAGRAM" as const, status: "NEW" as const, courseId: englishCourseA1.id },
      { name: "Aziza Mirzayeva", phone: "+998902223344", source: "TELEGRAM" as const, status: "FIRST_CALL" as const, courseId: itCourse.id },
      { name: "Bahrom Yusupov", phone: "+998903334455", source: "REFERRAL" as const, status: "PAYMENT_PENDING" as const, courseId: mathCourse.id },
      { name: "Charos Tosheva", phone: "+998904445566", source: "WEBSITE" as const, status: "CALLBACK" as const, courseId: englishCourseB1.id },
      { name: "Davron Normatov", phone: "+998905556677", source: "ADVERTISEMENT" as const, status: "NO_ANSWER" as const, courseId: itCourse.id },
      { name: "Elnora Qodirova", phone: "+998906667788", source: "INSTAGRAM" as const, status: "UNREVIEWED" as const, courseId: englishCourseA1.id },
      { name: "Firdavs Aliyev", phone: "+998907778899", source: "PHONE" as const, status: "TRIAL_LESSON" as const, courseId: mathCourse.id },
    ];

    for (const ld of leadData) {
      await prisma.lead.upsert({
        where: { id: `lead-${ld.phone}` },
        update: {},
        create: {
          centerId: CENTER_ID,
          id: `lead-${ld.phone}`,
          name: ld.name,
          phone: ld.phone,
          source: ld.source,
          status: ld.status,
          courseId: ld.courseId,
          operatorId: operatorRecord.id,
        },
      });
    }
    console.log("✅ Leadlar yaratildi");
  }

  console.log("");
  console.log("🎉 Seed muvaffaqiyatli yakunlandi!");
  console.log("");
  console.log("📋 Test foydalanuvchilar:");
  console.log("┌────────────────────────┬─────────────────┬──────────┐");
  console.log("│ Role                   │ Telefon         │ Parol    │");
  console.log("├────────────────────────┼─────────────────┼──────────┤");
  console.log("│ CREATOR (Platforma)    │ +998900000000   │ 123456   │");
  console.log("│ OWNER (Super admin)    │ +998901234567   │ 123456   │");
  console.log("│ CALL_CENTER (Operator) │ +998911234567   │ 123456   │");
  console.log("│ CALL_CENTER (Operator) │ +998921234567   │ 123456   │");
  console.log("│ TEACHER (O'qituvchi)   │ +998931234567   │ 123456   │");
  console.log("│ TEACHER (O'qituvchi)   │ +998941234567   │ 123456   │");
  console.log("└────────────────────────┴─────────────────┴──────────┘");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
