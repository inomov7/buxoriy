/**
 * Creator paneli: Click/Payme kalitlarini saqlash va niqoblash, faqat CREATOR ruxsati
 * va ikki markaz bo'yicha hisob-kitobni tekshiradi.
 *   npx tsx scripts/payment-settings-smoke.ts
 *
 * 1–2-qism lokal bazada (server shart emas). 3-qism ishlab turgan serverga HTTP so'rov yuboradi
 * (SMOKE_BASE_URL, standart http://localhost:3100); server javob bermasa — o'tkazib yuboriladi.
 * Hamma vaqtinchalik yozuvlar o'chiriladi, platforma sozlamalari avvalgi holiga qaytariladi.
 * Kalitlar soxta — faqat shu tekshiruv uchun.
 */
import "dotenv/config";

const BASE_URL = (process.env.SMOKE_BASE_URL || "http://localhost:3100").replace(/\/+$/, "");
const DAY = 24 * 60 * 60 * 1000;
let failures = 0;

function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "✔" : "✘"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}

async function main() {
  const { systemPrisma: db } = await import("../src/lib/db");
  const { createToken } = await import("../src/lib/auth");
  const settings = await import("../src/lib/platform-settings");
  const { paymeConfig, clickConfig, payInvoice } = await import("../src/lib/online-payments");
  const { settlement } = await import("../src/lib/settlement");
  const { recordPayment } = await import("../src/lib/billing");

  const tag = `pay-smoke-${Date.now()}`;
  const PAYME_SECRET = `smoke-payme-${tag}-A1B2`;
  const CLICK_SECRET = `smoke-click-${tag}-C3D4`;
  const TEST_SECRET = `smoke-test-${tag}-E5F6`;

  const snapshot = await db.platformSetting.findMany({ where: { key: { in: [...settings.PAYMENT_SETTING_KEYS] } } });
  const created = { users: [] as string[], centers: [] as string[], courses: [] as string[], subjects: [] as string[] };

  try {
    const creator = await db.user.create({
      data: { phone: `+99899${String(Date.now()).slice(-7)}`, password: "-", firstName: "Smoke", lastName: "Creator", role: "CREATOR" },
    });
    created.users.push(creator.id);

    // ── 1. Kalitlarni saqlash, shifrlash, niqoblash ─────────────────────
    let changed = await settings.savePaymentSettings(
      {
        PAYME_MERCHANT_ID: "smoke-merchant",
        PAYME_KEY: PAYME_SECRET,
        PAYME_TEST_KEY: TEST_SECRET,
        CLICK_SERVICE_ID: "111",
        CLICK_MERCHANT_ID: "222",
        CLICK_SECRET_KEY: CLICK_SECRET,
        PAYMENT_TEST_MODE: "0",
        PLATFORM_COMMISSION_PERCENT: "3",
      },
      [],
      creator.id
    );
    check("sozlamalar saqlandi", changed.includes("PAYME_KEY") && changed.includes("CLICK_SECRET_KEY"), changed);

    const row = await db.platformSetting.findUnique({ where: { key: "PAYME_KEY" } });
    check(
      "maxfiy kalit bazada shifrlangan",
      !!row?.secret && row.value.startsWith("v1:") && !row.value.includes(PAYME_SECRET),
      row?.value.slice(0, 12)
    );
    check("deshifrlash asl qiymatni beradi", settings.decryptSecret(row!.value) === PAYME_SECRET);
    const [, iv, tagB64, data] = row!.value.split(":");
    const tampered = ["v1", iv, tagB64, Buffer.from(Buffer.from(data, "base64").map((b) => b ^ 1)).toString("base64")].join(":");
    let tamperFailed = false;
    try {
      settings.decryptSecret(tampered);
    } catch {
      tamperFailed = true;
    }
    check("o'zgartirilgan shifrmatn rad etiladi (GCM)", tamperFailed);

    check("paymeConfig bazadagi kalitni oladi", (await paymeConfig())?.key === PAYME_SECRET);
    check("clickConfig bazadagi kalitni oladi", (await clickConfig())?.secretKey === CLICK_SECRET);

    let view = await settings.paymentSettingsView();
    const v = (k: string) => view.find((s) => s.key === k);
    check("PAYME_KEY niqoblangan", v("PAYME_KEY")?.value === "••••••A1B2" && v("PAYME_KEY")?.source === "db", v("PAYME_KEY"));
    check(
      "ko'rinishda maxfiy qiymatlar yo'q",
      ![PAYME_SECRET, CLICK_SECRET, TEST_SECRET].some((s) => JSON.stringify(view).includes(s))
    );
    check("oddiy maydon to'liq ko'rinadi", v("CLICK_SERVICE_ID")?.value === "111");

    await settings.savePaymentSettings({ PAYME_KEY: "", CLICK_SECRET_KEY: "" }, [], creator.id);
    check("bo'sh maxfiy maydon eski qiymatni saqlaydi", (await paymeConfig())?.key === PAYME_SECRET);

    await settings.savePaymentSettings({ PAYMENT_TEST_MODE: "1" }, [], creator.id);
    let payme = await paymeConfig();
    check(
      "sinov rejimi: test kaliti va test checkout",
      payme?.key === TEST_SECRET && payme.checkoutUrl === "https://checkout.test.paycom.uz",
      payme
    );
    changed = await settings.savePaymentSettings({ PAYMENT_TEST_MODE: "0" }, ["PAYME_TEST_KEY"], creator.id);
    view = await settings.paymentSettingsView();
    check(
      "maxfiy kalitni paneldan o'chirish",
      changed.includes("PAYME_TEST_KEY") && v("PAYME_TEST_KEY")?.source !== "db",
      v("PAYME_TEST_KEY")
    );
    payme = await paymeConfig();
    check("production rejimi", payme?.key === PAYME_SECRET && payme.checkoutUrl === "https://checkout.paycom.uz");

    let rejected = false;
    try {
      await settings.savePaymentSettings({ CLICK_SERVICE_ID: "abc" }, [], creator.id);
    } catch (e) {
      rejected = e instanceof settings.SettingsError;
    }
    check("noto'g'ri qiymat rad etiladi", rejected);
    rejected = false;
    try {
      await settings.savePaymentSettings({ PAYMENT_RETURN_URL: "javascript:alert(1)" }, [], creator.id);
    } catch (e) {
      rejected = e instanceof settings.SettingsError;
    }
    check("xavfli qaytish manzili rad etiladi", rejected);

    // ── 2. Ikki markaz bo'yicha hisob-kitob ──────────────────────────────
    const centers: { center: { id: string; name: string }; course: { id: string }; student: { id: string } }[] = [];
    for (const [i, bps] of [null, 500].entries()) {
      const center = await db.center.create({ data: { name: `${tag} markaz ${i ? "B" : "A"}`, code: `${tag}-${i}`, onlineCommissionBps: bps } });
      created.centers.push(center.id);
      const subject = await db.subject.create({ data: { name: `${tag}-${i}`, centerId: center.id } });
      created.subjects.push(subject.id);
      const course = await db.course.create({
        data: { name: `${tag} kurs ${i}`, price: 100_000, subjectId: subject.id, centerId: center.id },
      });
      created.courses.push(course.id);
      const student = await db.user.create({
        data: {
          phone: `+99898${String(Date.now() + i).slice(-7)}`,
          password: "-",
          firstName: `O'quvchi${i}`,
          lastName: "Smoke",
          role: "STUDENT",
          centerId: center.id,
          student: { create: {} },
        },
        include: { student: true },
      });
      created.users.push(student.id);
      centers.push({ center, course, student: student.student! });
    }
    const [A, B] = centers;

    async function pay(c: (typeof centers)[number], amount: number, provider: "CLICK" | "PAYME") {
      const inv = await db.paymentInvoice.create({
        data: {
          studentId: c.student.id,
          courseId: c.course.id,
          amount,
          provider,
          providerTransId: `${tag}-${Math.random()}`,
          providerState: 1,
          transCreatedAt: new Date(),
        },
      });
      await payInvoice(inv, {}, { providerState: 2, performedAt: new Date() });
      return db.paymentInvoice.findUniqueOrThrow({ where: { id: inv.id } });
    }

    const a1 = await pay(A, 100_000, "CLICK");
    await pay(A, 200_000, "PAYME");
    const b1 = await pay(B, 400_000, "PAYME");
    check("komissiya to'lov paytida yoziladi (A: umumiy 3%)", a1.commissionBps === 300, a1.commissionBps);
    check("komissiya to'lov paytida yoziladi (B: alohida 5%)", b1.commissionBps === 500, b1.commissionBps);

    // Kassada "Click" deb qayd etilgan to'lov markaz hisobiga tushgan — hisob-kitobga kirmasligi kerak
    await recordPayment({ studentId: A.student.id, courseId: A.course.id, amount: 999_000, method: "CLICK" });
    // A'ning 100 000 lik to'lovi qaytarildi
    await db.payment.update({ where: { id: a1.paymentId! }, data: { status: "REFUNDED", refundedAt: new Date() } });
    await db.centerPayout.create({ data: { centerId: A.center.id, amount: 50_000, paidAt: new Date(), createdById: creator.id } });
    // Stavka keyin o'zgarsa ham o'tgan to'lovlar komissiyasi o'zgarmaydi
    await settings.savePaymentSettings({ PLATFORM_COMMISSION_PERCENT: "10" }, [], creator.id);

    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const rows = await settlement({ from, to: new Date(from.getTime() + DAY), centerIds: [A.center.id, B.center.id] });
    const ra = rows.find((r) => r.centerId === A.center.id)!;
    const rb = rows.find((r) => r.centerId === B.center.id)!;
    check(
      "A: tushum 300 000, qaytarilgan 100 000, sof 200 000",
      ra.collected === 300_000 && ra.refunds === 100_000 && ra.net === 200_000 && ra.payments === 2,
      ra
    );
    check("A: komissiya 3% snapshot (6 000), markazga 194 000", ra.commission === 6_000 && ra.owed === 194_000, ra);
    check("A: o'tkazilgan 50 000, qoldiq 144 000", ra.paidOut === 50_000 && ra.balance === 144_000, ra);
    check("A: hozirgi stavka umumiy 10%", ra.commissionPercent === 10 && !ra.customCommission, ra);
    check(
      "B: 400 000, komissiya 5% = 20 000, qoldiq 380 000",
      rb.collected === 400_000 && rb.commission === 20_000 && rb.owed === 380_000 && rb.balance === 380_000,
      rb
    );
    const old = await settlement({
      from: new Date(from.getTime() - 400 * DAY),
      to: new Date(from.getTime() - 300 * DAY),
      centerIds: [A.center.id],
    });
    check("boshqa davr: tushum 0, qoldiq o'zgarmaydi", old[0].collected === 0 && old[0].balance === 144_000, old[0]);

    // ── 3. HTTP: ruxsatlar va niqoblash ─────────────────────────────────
    const alive = await fetch(`${BASE_URL}/api/v1/creator/payment-settings`).then(
      () => true,
      () => false
    );
    if (!alive) {
      console.log(`… ${BASE_URL} javob bermadi — HTTP tekshiruvlari o'tkazib yuborildi`);
    } else {
      async function tokenFor(role: "CREATOR" | "OWNER" | "TEACHER", centerId: string | null) {
        const user = await db.user.create({
          data: {
            phone: `+99897${String(Date.now() + Math.floor(Math.random() * 1000)).slice(-7)}`,
            password: "-",
            firstName: `Smoke${role}`,
            lastName: "Test",
            role,
            centerId,
            ...(role === "TEACHER" ? { teacher: { create: {} } } : {}),
          },
        });
        created.users.push(user.id);
        const session = await db.userSession.create({
          data: { userId: user.id, channel: "web", expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
        });
        return createToken({
          userId: user.id,
          phone: user.phone,
          role,
          firstName: user.firstName,
          lastName: user.lastName,
          sv: user.sessionVersion,
          sid: session.id,
          centerId,
        });
      }
      const tokens = {
        creator: await tokenFor("CREATOR", null),
        owner: await tokenFor("OWNER", A.center.id),
        teacher: await tokenFor("TEACHER", A.center.id),
      };
      const call = async (token: string, path: string, method = "GET", body?: unknown) => {
        const res = await fetch(`${BASE_URL}${path}`, {
          method,
          headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        return { status: res.status, text: await res.text() };
      };

      const creatorOnly: [string, string, unknown?][] = [
        ["/api/v1/creator/payment-settings", "GET"],
        ["/api/v1/creator/payment-settings", "PUT", { values: { CLICK_MERCHANT_USER_ID: "1" } }],
        ["/api/v1/creator/settlements", "GET"],
        [`/api/v1/creator/settlements/${A.center.id}`, "GET"],
        ["/api/v1/creator/settlements/payouts", "POST", { centerId: A.center.id, amount: 1, paidAt: "2026-01-01" }],
        ["/api/v1/creator/settlements/commission", "PUT", { centerId: A.center.id, percent: 0 }],
        ["/api/v1/creator/settlements/export", "GET"],
      ];
      for (const who of ["owner", "teacher"] as const) {
        const statuses = [];
        for (const [path, method, body] of creatorOnly) statuses.push((await call(tokens[who], path, method, body)).status);
        check(`${who}: Creator API'lari → 403`, statuses.every((s) => s === 403), statuses);
      }
      const anon = await fetch(`${BASE_URL}/api/v1/creator/payment-settings`);
      check("tokensiz → 401", anon.status === 401, anon.status);

      const got = await call(tokens.creator, "/api/v1/creator/payment-settings");
      check("creator: GET 200", got.status === 200, got.status);
      check(
        "creator: javobda maxfiy kalitlar yo'q, niqob bor",
        ![PAYME_SECRET, CLICK_SECRET].some((s) => got.text.includes(s)) && got.text.includes("••••••A1B2"),
        got.text.slice(0, 200)
      );
      check("creator: callback manzillari", got.text.includes("/api/v1/payments/click/complete"));

      const put = await call(tokens.creator, "/api/v1/creator/payment-settings", "PUT", {
        values: { PAYME_KEY: "", CLICK_SECRET_KEY: "", CLICK_MERCHANT_USER_ID: "77" },
      });
      settings.invalidatePaymentSettings();
      const s = await settings.paymentSettings();
      check(
        "creator: PUT bo'sh maxfiy maydon — kalit o'zgarmadi",
        put.status === 200 && s.PAYME_KEY === PAYME_SECRET && s.CLICK_SECRET_KEY === CLICK_SECRET && s.CLICK_MERCHANT_USER_ID === "77",
        put.status
      );
      check("creator: PUT javobida ham kalit yo'q", !put.text.includes(PAYME_SECRET));
      const auditRow = await db.auditLog.findFirst({
        where: { action: "PAYMENT_SETTINGS_UPDATE", user: { firstName: "SmokeCREATOR" } },
        orderBy: { createdAt: "desc" },
      });
      check(
        "audit yozuvi (qiymatlarsiz)",
        !!auditRow && !JSON.stringify(auditRow.newValue).includes(PAYME_SECRET),
        auditRow?.newValue
      );

      const payout = await call(tokens.creator, "/api/v1/creator/settlements/payouts", "POST", {
        centerId: B.center.id,
        amount: 80_000,
        paidAt: `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`,
        note: "smoke",
      });
      check("creator: o'tkazma qayd etildi", payout.status === 201, payout.text);

      const list = await call(tokens.creator, "/api/v1/creator/settlements");
      const data = JSON.parse(list.text) as { rows: { centerId: string; balance: number }[] };
      check(
        "creator: ikkala markaz qatori, B qoldig'i 300 000",
        data.rows.some((r) => r.centerId === A.center.id) && data.rows.find((r) => r.centerId === B.center.id)?.balance === 300_000,
        data.rows.filter((r) => r.centerId === B.center.id)
      );

      const ownerView = await call(tokens.owner, "/api/v1/owner/online-settlement");
      const ov = JSON.parse(ownerView.text) as { summary: { centerName: string; balance: number }; payments: unknown[] };
      check(
        "owner: faqat o'z markazi (A), qoldiq 144 000",
        ownerView.status === 200 && ov.summary.centerName === A.center.name && ov.summary.balance === 144_000 && ov.payments.length === 2,
        ov.summary
      );
      check(
        "owner: boshqa markaz va kalitlar ko'rinmaydi",
        !ownerView.text.includes(B.center.name) && !ownerView.text.includes(B.center.id) && !ownerView.text.includes(PAYME_SECRET)
      );
      const teacherView = await call(tokens.teacher, "/api/v1/owner/online-settlement");
      check("teacher: owner hisob-kitobi → 403", teacherView.status === 403, teacherView.status);
    }
  } finally {
    const users = created.users;
    await db.paymentInvoice.deleteMany({ where: { courseId: { in: created.courses } } });
    await db.payment.deleteMany({ where: { courseId: { in: created.courses } } });
    await db.subscription.deleteMany({ where: { courseId: { in: created.courses } } });
    await db.notification.deleteMany({ where: { userId: { in: users } } });
    await db.auditLog.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.course.deleteMany({ where: { id: { in: created.courses } } });
    await db.subject.deleteMany({ where: { id: { in: created.subjects } } });
    await db.center.deleteMany({ where: { id: { in: created.centers } } });
    // Platforma sozlamalarini avvalgi holiga qaytaramiz
    await db.platformSetting.deleteMany({ where: { key: { in: [...settings.PAYMENT_SETTING_KEYS] } } });
    if (snapshot.length) await db.platformSetting.createMany({ data: snapshot });
    settings.invalidatePaymentSettings();
    await db.$disconnect();
  }

  console.log(failures ? `\n${failures} ta tekshiruv muvaffaqiyatsiz` : "\nHammasi o'tdi");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
