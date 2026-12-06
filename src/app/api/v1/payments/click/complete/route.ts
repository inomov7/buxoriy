import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { BillingError } from "@/lib/billing";
import { CLICK, clickReply, hasFields, readClickParams, verifyClickSign } from "@/lib/click";
import { findInvoiceByOrder, payInvoice } from "@/lib/online-payments";

const FIELDS = [
  "click_trans_id",
  "service_id",
  "merchant_trans_id",
  "merchant_prepare_id",
  "amount",
  "action",
  "sign_time",
  "sign_string",
];

/** Click SHOP-API — Complete (action=1). Click kabinetida "Complete URL" sifatida ko'rsatiladi. */
export async function POST(req: NextRequest) {
  const p = await readClickParams(req);
  try {
    if (!hasFields(p, FIELDS)) return clickReply(p, CLICK.BAD_REQUEST);
    if (!(await verifyClickSign(p, true))) return clickReply(p, CLICK.SIGN_FAILED);
    if (p.action !== "1") return clickReply(p, CLICK.ACTION_NOT_FOUND);

    let invoice = await findInvoiceByOrder("CLICK", p.merchant_trans_id);
    if (!invoice) return clickReply(p, CLICK.ORDER_NOT_FOUND);
    if (String(invoice.orderNumber) !== p.merchant_prepare_id || invoice.providerTransId !== p.click_trans_id) {
      return clickReply(p, CLICK.TRANSACTION_NOT_FOUND);
    }
    const confirmed = { merchant_confirm_id: invoice.orderNumber };

    // Takroriy Complete — shu tranzaksiya allaqachon qayd etilgan, abonement qayta uzaytirilmaydi
    if (invoice.status === "PAID") return clickReply(p, CLICK.SUCCESS, confirmed);
    if (invoice.status === "CANCELLED") return clickReply(p, CLICK.CANCELLED);
    if (Math.abs(Number(p.amount) - invoice.amount) > 0.01) return clickReply(p, CLICK.BAD_AMOUNT);

    // Click tomonida to'lov amalga oshmadi (masalan, mablag' yetarli emas) — hisobni bekor qilamiz
    if (Number(p.error) < 0) {
      await prisma.paymentInvoice.updateMany({
        where: { id: invoice.id, status: "PENDING", providerTransId: p.click_trans_id },
        data: { status: "CANCELLED", providerState: -1, cancelledAt: new Date() },
      });
      return clickReply(p, CLICK.CANCELLED);
    }

    try {
      await payInvoice(invoice, {}, { providerState: 2, performedAt: new Date() });
    } catch (e) {
      if (e instanceof BillingError) return clickReply(p, CLICK.UPDATE_FAILED);
      throw e;
    }

    invoice = await prisma.paymentInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
    if (invoice.status !== "PAID" || invoice.providerTransId !== p.click_trans_id) {
      return clickReply(p, CLICK.CANCELLED);
    }
    return clickReply(p, CLICK.SUCCESS, confirmed);
  } catch (e) {
    console.error("Click complete error:", e);
    return clickReply(p, CLICK.UPDATE_FAILED);
  }
}
