/**
 * Click / Payme callback'larini lokal bazada simulyatsiya qiladi (server shart emas).
 *   npx tsx scripts/payments-smoke.ts
 *
 * Vaqtinchalik o'quvchi va kurs yaratadi, to'lov hisobidan boshlab Payme va Click
 * sandbox so'rovlarini (takroriy va parallel holda) yuboradi, abonement har bir to'lovga
 * aynan bir marta uzaytirilganini tekshiradi va oxirida hamma narsani o'chiradi.
 * Kalitlar haqiqiy bo'lishi shart emas — skript faqat shu jarayon uchun soxta qiymat qo'yadi.
 */
import "dotenv/config";
import { createHash } from "crypto";
import { NextRequest } from "next/server";

process.env.PAYME_MERCHANT_ID = "smoke-merchant";
process.env.PAYME_KEY = "smoke-payme-key";
process.env.PAYME_CHECKOUT_URL = "https://checkout.test.paycom.uz";
process.env.CLICK_SERVICE_ID = "11111";
process.env.CLICK_MERCHANT_ID = "22222";
process.env.CLICK_SECRET_KEY = "smoke-click-secret";

const BASE = "http://localhost/api/v1";
const DAY = 24 * 60 * 60 * 1000;
let failures = 0;

function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "✔" : "✘"} ${name}${ok || detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}

async function main() {
  const { prisma } = await import("../src/lib/db");
  const payme = await import("../src/app/api/v1/payments/payme/route");
  const prepare = await import("../src/app/api/v1/payments/click/prepare/route");
  const complete = await import("../src/app/api/v1/payments/click/complete/route");
  const { checkoutUrl } = await import("../src/lib/online-payments");

  // Creator panelida saqlangan kalitlar env'dan ustun — tekshiruv vaqtida soxta env kalitlari ishlashi uchun
  // bazadagi to'lov sozlamalari vaqtincha olib turiladi va oxirida qaytariladi
  const settings = await import("../src/lib/platform-settings");
  const savedSettings = await prisma.platformSetting.findMany({ where: { key: { in: [...settings.PAYMENT_SETTING_KEYS] } } });
  await prisma.platformSetting.deleteMany({ where: { key: { in: [...settings.PAYMENT_SETTING_KEYS] } } });
  settings.invalidatePaymentSettings();

  const tag = `smoke-${Date.now()}`;
  const subject = await prisma.subject.create({ data: { name: tag } });
  const course = await prisma.course.create({
    data: { name: `${tag} kursi`, price: 250_000, subscriptionDays: 30, subjectId: subject.id },
  });
  const user = await prisma.user.create({
    data: {
      phone: `+998${String(Date.now()).slice(-9)}`,
      password: "-",
      firstName: "Smoke",
      lastName: "Test",
      role: "STUDENT",
      student: { create: {} },
    },
    include: { student: true },
  });
  const student = user.student!;
  // Avvaldan faol abonement — to'lovlar shu tugash sanasidan boshlab uzaytirilishi kerak
  const startEnd = new Date(Date.now() + 5 * DAY);
  await prisma.subscription.create({
    data: { studentId: student.id, courseId: course.id, startDate: new Date(), endDate: startEnd },
  });

  const subEnd = async () =>
    (await prisma.subscription.findFirstOrThrow({ where: { studentId: student.id, courseId: course.id } })).endDate;
  const paymentCount = () => prisma.payment.count({ where: { studentId: student.id } });

  // Hisob (invoice) yaratish — avval mobil ilova checkout'i qilardi, endi to'g'ridan-to'g'ri
  async function startCheckout(provider: string) {
    const invoice = await prisma.paymentInvoice.create({
      data: { studentId: student.id, courseId: course.id, amount: course.price, months: 1, provider: provider === "click" ? "CLICK" : "PAYME" },
    });
    return { status: 201, body: { url: await checkoutUrl(invoice), order_id: invoice.orderNumber, amount: invoice.amount } };
  }

  const paymeAuth = `Basic ${Buffer.from(`Paycom:${process.env.PAYME_KEY}`).toString("base64")}`;
  let rpcId = 0;
  async function rpc(method: string, params: Record<string, unknown>, auth = paymeAuth) {
    const res = await payme.POST(
      new NextRequest(`${BASE}/payments/payme`, {
        method: "POST",
        headers: { authorization: auth, "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
      })
    );
    return res.json();
  }

  function clickForm(p: Record<string, string>) {
    const sign = createHash("md5")
      .update(
        p.click_trans_id +
          p.service_id +
          process.env.CLICK_SECRET_KEY +
          p.merchant_trans_id +
          (p.merchant_prepare_id ?? "") +
          p.amount +
          p.action +
          p.sign_time
      )
      .digest("hex");
    return new URLSearchParams({ ...p, sign_string: p.sign_string ?? sign }).toString();
  }
  async function click(route: typeof prepare, p: Record<string, string>) {
    const res = await route.POST(
      new NextRequest(`${BASE}/payments/click/x`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: clickForm(p),
      })
    );
    return res.json();
  }

  try {
    // ── Payme ─────────────────────────────────────────────────────────────
    const pc = await startCheckout("payme");
    check("checkout(payme) 201", pc.status === 201, pc);
    const decoded = Buffer.from(String(pc.body.url).split("/").pop()!, "base64").toString();
    check(
      "Payme checkout URL",
      String(pc.body.url).startsWith("https://checkout.test.paycom.uz/") &&
        decoded.includes(`ac.order_id=${pc.body.order_id}`) &&
        decoded.includes(`a=${250_000 * 100}`),
      decoded
    );
    const order = { order_id: String(pc.body.order_id) };
    const tiyin = pc.body.amount * 100;
    const transId = `payme-${tag}`;

    let r = await rpc("CheckPerformTransaction", { amount: tiyin, account: order }, "Basic d3Jvbmc6a2V5");
    check("noto'g'ri auth → -32504", r.error?.code === -32504, r);
    r = await rpc("CheckPerformTransaction", { amount: tiyin + 100, account: order });
    check("noto'g'ri summa → -31001", r.error?.code === -31001, r);
    r = await rpc("CheckPerformTransaction", { amount: tiyin, account: { order_id: "999999999" } });
    check("yo'q buyurtma → -31050", r.error?.code === -31050, r);
    r = await rpc("CheckPerformTransaction", { amount: tiyin, account: order });
    check("CheckPerformTransaction allow", r.result?.allow === true, r);

    const created = await rpc("CreateTransaction", { id: transId, time: Date.now(), amount: tiyin, account: order });
    check("CreateTransaction state=1", created.result?.state === 1, created);
    r = await rpc("CreateTransaction", { id: transId, time: Date.now(), amount: tiyin, account: order });
    check(
      "CreateTransaction takroriy → o'sha natija",
      r.result?.create_time === created.result?.create_time && r.result?.transaction === created.result?.transaction,
      r
    );
    r = await rpc("CreateTransaction", { id: `${transId}-b`, time: Date.now(), amount: tiyin, account: order });
    check("boshqa tranzaksiya, band buyurtma → -31052", r.error?.code === -31052, r);

    const performed = await Promise.all([
      rpc("PerformTransaction", { id: transId }),
      rpc("PerformTransaction", { id: transId }),
      rpc("PerformTransaction", { id: transId }),
    ]);
    check(
      "PerformTransaction ×3 parallel → state=2",
      performed.every((x) => x.result?.state === 2 && x.result.perform_time === performed[0].result.perform_time),
      performed
    );
    let end = await subEnd();
    check("Payme: abonement aynan 30 kunga uzaydi", end.getTime() === startEnd.getTime() + 30 * DAY, end);
    check("Payme: bitta to'lov yozildi", (await paymentCount()) === 1);
    const paymePayment = await prisma.payment.findFirst({ where: { studentId: student.id, provider: "PAYME" } });
    check("Payment.provider=PAYME, transactionId", paymePayment?.transactionId === transId, paymePayment);

    r = await rpc("CheckTransaction", { id: transId });
    check("CheckTransaction state=2", r.result?.state === 2 && r.result.perform_time > 0, r);
    r = await rpc("CancelTransaction", { id: transId, reason: 5 });
    check("bajarilganini bekor qilish → -31007", r.error?.code === -31007, r);
    r = await rpc("GetStatement", { from: Date.now() - DAY, to: Date.now() + DAY });
    check(
      "GetStatement tranzaksiyani qaytaradi",
      r.result?.transactions?.some((t: { id: string; state: number }) => t.id === transId && t.state === 2),
      r
    );
    r = await rpc("CheckPerformTransaction", { amount: tiyin, account: order });
    check("to'langan buyurtma → -31051", r.error?.code === -31051, r);
    r = await rpc("CheckTransaction", { id: "nope" });
    check("yo'q tranzaksiya → -31003", r.error?.code === -31003, r);

    // Bekor qilingan Payme tranzaksiyasi abonementga ta'sir qilmaydi
    const pc2 = await startCheckout("payme");
    const order2 = { order_id: String(pc2.body.order_id) };
    const trans2 = `payme-${tag}-2`;
    await rpc("CreateTransaction", { id: trans2, time: Date.now(), amount: tiyin, account: order2 });
    r = await rpc("CancelTransaction", { id: trans2, reason: 3 });
    check("CancelTransaction state=-1", r.result?.state === -1 && r.result.cancel_time > 0, r);
    const again = await rpc("CancelTransaction", { id: trans2, reason: 3 });
    check("CancelTransaction takroriy → o'sha cancel_time", again.result?.cancel_time === r.result?.cancel_time, again);
    r = await rpc("PerformTransaction", { id: trans2 });
    check("bekor qilinganini bajarish → -31008", r.error?.code === -31008, r);
    r = await rpc("CheckTransaction", { id: trans2 });
    check("CheckTransaction state=-1, reason=3", r.result?.state === -1 && r.result.reason === 3, r);
    check("bekor qilish abonementni o'zgartirmadi", (await subEnd()).getTime() === end.getTime());

    // ── Click ─────────────────────────────────────────────────────────────
    const cc = await startCheckout("click");
    check("checkout(click) 201", cc.status === 201, cc);
    const cUrl = new URL(cc.body.url);
    check(
      "Click checkout URL",
      cUrl.host === "my.click.uz" && cUrl.searchParams.get("transaction_param") === String(cc.body.order_id),
      cc.body.url
    );
    const base = {
      click_trans_id: String(Date.now()),
      service_id: process.env.CLICK_SERVICE_ID!,
      click_paydoc_id: "777",
      merchant_trans_id: String(cc.body.order_id),
      amount: `${cc.body.amount}.00`,
      error: "0",
      error_note: "Success",
      sign_time: "2026-10-20 12:00:00",
    };

    r = await click(prepare, { ...base, action: "0", sign_string: "bad" });
    check("Click noto'g'ri imzo → -1", r.error === -1, r);
    r = await click(prepare, { ...base, action: "0", amount: "1000" });
    check("Click noto'g'ri summa → -2", r.error === -2, r);
    const prep = await click(prepare, { ...base, action: "0" });
    check("Click prepare → 0", prep.error === 0 && prep.merchant_prepare_id === cc.body.order_id, prep);
    r = await click(prepare, { ...base, action: "0" });
    check("Click prepare takroriy → o'sha prepare_id", r.error === 0 && r.merchant_prepare_id === prep.merchant_prepare_id, r);

    const done = { ...base, action: "1", merchant_prepare_id: String(prep.merchant_prepare_id) };
    const completes = await Promise.all([click(complete, done), click(complete, done), click(complete, done)]);
    check("Click complete ×3 parallel → 0", completes.every((x) => x.error === 0), completes);
    r = await click(complete, done);
    check("Click complete takroriy → 0", r.error === 0 && r.merchant_confirm_id === cc.body.order_id, r);
    end = await subEnd();
    check("Click: abonement yana aynan 30 kunga uzaydi", end.getTime() === startEnd.getTime() + 60 * DAY, end);
    check("jami ikkita to'lov", (await paymentCount()) === 2);

    // Click tomonida xato bilan tugagan to'lov — hisob bekor qilinadi
    const cc2 = await startCheckout("click");
    const base2 = { ...base, click_trans_id: String(Date.now() + 1), merchant_trans_id: String(cc2.body.order_id) };
    const prep2 = await click(prepare, { ...base2, action: "0" });
    r = await click(complete, {
      ...base2,
      action: "1",
      merchant_prepare_id: String(prep2.merchant_prepare_id),
      error: "-5017",
    });
    check("Click complete error<0 → -9", r.error === -9, r);
    r = await click(prepare, { ...base2, action: "0" });
    check("bekor qilingan hisobga prepare → -9", r.error === -9, r);
    check("xato to'lov abonementni o'zgartirmadi", (await subEnd()).getTime() === end.getTime());
    check("to'lovlar soni o'zgarmadi", (await paymentCount()) === 2);
  } finally {
    await prisma.paymentInvoice.deleteMany({ where: { studentId: student.id } });
    await prisma.payment.deleteMany({ where: { studentId: student.id } });
    await prisma.subscription.deleteMany({ where: { studentId: student.id } });
    await prisma.notification.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
    await prisma.course.delete({ where: { id: course.id } });
    await prisma.subject.delete({ where: { id: subject.id } });
    if (savedSettings.length) await prisma.platformSetting.createMany({ data: savedSettings });
    await prisma.$disconnect();
  }

  console.log(failures ? `\n${failures} ta tekshiruv muvaffaqiyatsiz` : "\nHammasi o'tdi");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
