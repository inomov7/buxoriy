import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { CLICK, clickReply, hasFields, readClickParams, verifyClickSign } from "@/lib/click";
import { findInvoiceByOrder } from "@/lib/online-payments";

const FIELDS = ["click_trans_id", "service_id", "merchant_trans_id", "amount", "action", "sign_time", "sign_string"];

/** Click SHOP-API — Prepare (action=0). Click kabinetida "Prepare URL" sifatida ko'rsatiladi. */
export async function POST(req: NextRequest) {
  const p = await readClickParams(req);
  try {
    if (!hasFields(p, FIELDS)) return clickReply(p, CLICK.BAD_REQUEST);
    if (!(await verifyClickSign(p, false))) return clickReply(p, CLICK.SIGN_FAILED);
    if (p.action !== "0") return clickReply(p, CLICK.ACTION_NOT_FOUND);

    const invoice = await findInvoiceByOrder("CLICK", p.merchant_trans_id);
    if (!invoice) return clickReply(p, CLICK.ORDER_NOT_FOUND);
    if (invoice.status === "PAID") return clickReply(p, CLICK.ALREADY_PAID);
    if (invoice.status === "CANCELLED") return clickReply(p, CLICK.CANCELLED);
    if (Math.abs(Number(p.amount) - invoice.amount) > 0.01) return clickReply(p, CLICK.BAD_AMOUNT);

    // Takroriy Prepare (yoki foydalanuvchining yangi urinishi) — hisobni shu tranzaksiyaga bog'laymiz
    if (invoice.providerTransId !== p.click_trans_id) {
      const claimed = await prisma.paymentInvoice.updateMany({
        where: { id: invoice.id, status: "PENDING" },
        data: { providerTransId: p.click_trans_id, providerState: 1, transCreatedAt: new Date() },
      });
      if (claimed.count === 0) return clickReply(p, CLICK.ALREADY_PAID);
    }

    return clickReply(p, CLICK.SUCCESS, { merchant_prepare_id: invoice.orderNumber });
  } catch (e) {
    console.error("Click prepare error:", e);
    return clickReply(p, CLICK.UPDATE_FAILED);
  }
}
