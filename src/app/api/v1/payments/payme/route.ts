import { NextRequest, NextResponse } from "next/server";
import type { PaymentInvoice } from "@prisma/client";
import { prisma } from "@/lib/db";
import { BillingError } from "@/lib/billing";
import { findInvoiceByOrder, payInvoice, paymeConfig, safeEqual } from "@/lib/online-payments";

/**
 * Payme Merchant API (JSON-RPC 2.0). Payme kabinetida "Endpoint URL" sifatida shu manzil ko'rsatiladi:
 *   POST /api/v1/payments/payme   (Authorization: Basic base64("Paycom:" + PAYME_KEY))
 * Hisob maydoni: `order_id` (PaymentInvoice.orderNumber).
 */

// Yaratilgan, lekin bajarilmagan tranzaksiya 12 soatdan keyin bekor qilinadi (Payme talabi)
const TIMEOUT_MS = 12 * 60 * 60 * 1000;

type Message = { uz: string; ru: string; en: string };

class PaymeError extends Error {
  constructor(public code: number, public msg: Message, public data?: string) {
    super(msg.en);
  }
}

const E = {
  auth: () => new PaymeError(-32504, { uz: "Ruxsat yo'q", ru: "Недостаточно привилегий", en: "Insufficient privileges" }),
  parse: () => new PaymeError(-32700, { uz: "JSON xato", ru: "Ошибка разбора JSON", en: "Parse error" }),
  request: () => new PaymeError(-32600, { uz: "So'rov noto'g'ri", ru: "Неверный запрос", en: "Invalid request" }),
  method: (m: string) => new PaymeError(-32601, { uz: "Metod topilmadi", ru: "Метод не найден", en: "Method not found" }, m),
  amount: () => new PaymeError(-31001, { uz: "Summa noto'g'ri", ru: "Неверная сумма", en: "Incorrect amount" }),
  notFound: () =>
    new PaymeError(-31003, { uz: "Tranzaksiya topilmadi", ru: "Транзакция не найдена", en: "Transaction not found" }),
  cantCancel: () =>
    new PaymeError(-31007, {
      uz: "To'lov bajarilgan, bekor qilib bo'lmaydi",
      ru: "Невозможно отменить транзакцию: услуга предоставлена",
      en: "Cannot cancel: service already provided",
    }),
  cantPerform: () =>
    new PaymeError(-31008, {
      uz: "Amalni bajarib bo'lmaydi",
      ru: "Невозможно выполнить операцию",
      en: "Unable to perform operation",
    }),
  order: () =>
    new PaymeError(-31050, { uz: "Buyurtma topilmadi", ru: "Заказ не найден", en: "Order not found" }, "order_id"),
  orderClosed: () =>
    new PaymeError(
      -31051,
      { uz: "Buyurtma to'langan yoki bekor qilingan", ru: "Заказ оплачен или отменён", en: "Order already paid or cancelled" },
      "order_id"
    ),
  orderBusy: () =>
    new PaymeError(
      -31052,
      { uz: "Buyurtma boshqa to'lov bilan band", ru: "Заказ ожидает другую оплату", en: "Order is awaiting another payment" },
      "order_id"
    ),
};

type Params = Record<string, unknown>;
const ms = (d: Date | null) => (d ? d.getTime() : 0);

async function authorized(req: NextRequest) {
  const cfg = await paymeConfig();
  const header = req.headers.get("authorization") || "";
  if (!cfg || !header.startsWith("Basic ")) return false;
  const decoded = Buffer.from(header.slice(6), "base64").toString();
  const password = decoded.slice(decoded.indexOf(":") + 1);
  return decoded.includes(":") && safeEqual(password, cfg.key);
}

async function orderFor(params: Params) {
  const account = params.account as Record<string, unknown> | undefined;
  const invoice = await findInvoiceByOrder("PAYME", account?.order_id);
  if (!invoice) throw E.order();
  if (typeof params.amount !== "number" || params.amount !== invoice.amount * 100) throw E.amount();
  if (invoice.status !== "PENDING") throw E.orderClosed();
  return invoice;
}

async function byTransaction(params: Params) {
  if (typeof params.id !== "string" || !params.id) throw E.request();
  const invoice = await prisma.paymentInvoice.findUnique({
    where: { provider_providerTransId: { provider: "PAYME", providerTransId: params.id } },
  });
  if (!invoice) throw E.notFound();
  return invoice;
}

const expired = (inv: PaymentInvoice) => Date.now() - ms(inv.transCreatedAt) > TIMEOUT_MS;

/** Bajarilmagan (state=1) tranzaksiyani bekor qiladi; yangilangan hisobni qaytaradi. */
async function cancelPending(inv: PaymentInvoice, reason: number) {
  await prisma.paymentInvoice.updateMany({
    where: { id: inv.id, providerState: 1, status: "PENDING" },
    data: { providerState: -1, status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason },
  });
  return prisma.paymentInvoice.findUniqueOrThrow({ where: { id: inv.id } });
}

async function fiscalDetail(invoice: PaymentInvoice) {
  // Fiskal chek uchun MXIK (IKPU) kodi Payme kabinetida talab qilinsa — Creator panelida kiritiladi
  const cfg = await paymeConfig();
  if (!cfg?.ikpuCode || !cfg.packageCode) return undefined;
  return {
    receipt_type: 0,
    items: [
      {
        title: `Abonement, buyurtma #${invoice.orderNumber}`,
        price: invoice.amount * 100,
        count: 1,
        code: cfg.ikpuCode,
        package_code: cfg.packageCode,
        vat_percent: cfg.vatPercent,
      },
    ],
  };
}

const methods: Record<string, (p: Params) => Promise<unknown>> = {
  async CheckPerformTransaction(params) {
    const invoice = await orderFor(params);
    if (invoice.providerTransId) throw E.orderBusy();
    const detail = await fiscalDetail(invoice);
    return detail ? { allow: true, detail } : { allow: true };
  },

  async CreateTransaction(params) {
    if (typeof params.id !== "string" || !params.id || typeof params.time !== "number") throw E.request();
    const id = params.id;

    const existing = await prisma.paymentInvoice.findUnique({
      where: { provider_providerTransId: { provider: "PAYME", providerTransId: id } },
    });
    if (existing) {
      if (existing.providerState !== 1) throw E.cantPerform();
      if (expired(existing)) {
        await cancelPending(existing, 4);
        throw E.cantPerform();
      }
      return { create_time: ms(existing.transCreatedAt), transaction: existing.id, state: 1 };
    }

    const invoice = await orderFor(params);
    if (invoice.providerTransId) throw E.orderBusy();

    const claimed = await prisma.paymentInvoice.updateMany({
      where: { id: invoice.id, status: "PENDING", providerTransId: null },
      data: { providerTransId: id, providerState: 1, providerTime: new Date(params.time), transCreatedAt: new Date() },
    });
    const fresh = await prisma.paymentInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
    if (claimed.count === 0 && fresh.providerTransId !== id) throw E.orderBusy();
    return { create_time: ms(fresh.transCreatedAt), transaction: fresh.id, state: 1 };
  },

  async PerformTransaction(params) {
    let inv = await byTransaction(params);
    if (inv.providerState === 1) {
      if (expired(inv)) {
        await cancelPending(inv, 4);
        throw E.cantPerform();
      }
      try {
        await payInvoice(inv, { providerState: 1 }, { providerState: 2, performedAt: new Date() });
      } catch (e) {
        if (e instanceof BillingError) throw E.cantPerform();
        throw e;
      }
      inv = await prisma.paymentInvoice.findUniqueOrThrow({ where: { id: inv.id } });
    }
    if (inv.providerState !== 2) throw E.cantPerform();
    return { transaction: inv.id, perform_time: ms(inv.performedAt), state: 2 };
  },

  async CancelTransaction(params) {
    let inv = await byTransaction(params);
    if (inv.providerState === 1) {
      const reason = typeof params.reason === "number" ? params.reason : null;
      inv = await cancelPending(inv, reason ?? 0);
    }
    // Abonement allaqachon uzaytirilgan — pulni qaytarish faqat markaz orqali
    if (inv.providerState === 2) throw E.cantCancel();
    return { transaction: inv.id, cancel_time: ms(inv.cancelledAt), state: inv.providerState };
  },

  async CheckTransaction(params) {
    const inv = await byTransaction(params);
    return {
      create_time: ms(inv.transCreatedAt),
      perform_time: ms(inv.performedAt),
      cancel_time: ms(inv.cancelledAt),
      transaction: inv.id,
      state: inv.providerState,
      reason: inv.cancelReason ?? null,
    };
  },

  async GetStatement(params) {
    if (typeof params.from !== "number" || typeof params.to !== "number") throw E.request();
    const rows = await prisma.paymentInvoice.findMany({
      where: {
        provider: "PAYME",
        providerTransId: { not: null },
        transCreatedAt: { gte: new Date(params.from), lte: new Date(params.to) },
      },
      orderBy: { transCreatedAt: "asc" },
    });
    return {
      transactions: rows.map((inv) => ({
        id: inv.providerTransId,
        time: ms(inv.providerTime),
        amount: inv.amount * 100,
        account: { order_id: String(inv.orderNumber) },
        create_time: ms(inv.transCreatedAt),
        perform_time: ms(inv.performedAt),
        cancel_time: ms(inv.cancelledAt),
        transaction: inv.id,
        state: inv.providerState,
        reason: inv.cancelReason ?? null,
      })),
    };
  },
};

export async function POST(req: NextRequest) {
  let id: unknown = null;
  try {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      throw E.parse();
    }
    if (!body || typeof body !== "object") throw E.request();
    id = body.id ?? null;

    if (!(await authorized(req))) throw E.auth();
    if (typeof body.method !== "string" || !body.params || typeof body.params !== "object") throw E.request();
    const handler = methods[body.method];
    if (!handler) throw E.method(body.method);

    const result = await handler(body.params as Params);
    return NextResponse.json({ jsonrpc: "2.0", id, result });
  } catch (e) {
    if (e instanceof PaymeError) {
      return NextResponse.json({ jsonrpc: "2.0", id, error: { code: e.code, message: e.msg, data: e.data } });
    }
    console.error("Payme error:", e);
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32400, message: { uz: "Tizim xatosi", ru: "Системная ошибка", en: "System error" } },
    });
  }
}
