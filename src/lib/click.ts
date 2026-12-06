import { NextRequest, NextResponse } from "next/server";
import { clickConfig, md5, safeEqual } from "@/lib/online-payments";

/** Click SHOP-API javob kodlari */
export const CLICK = {
  SUCCESS: 0,
  SIGN_FAILED: -1,
  BAD_AMOUNT: -2,
  ACTION_NOT_FOUND: -3,
  ALREADY_PAID: -4,
  ORDER_NOT_FOUND: -5,
  TRANSACTION_NOT_FOUND: -6,
  UPDATE_FAILED: -7,
  BAD_REQUEST: -8,
  CANCELLED: -9,
} as const;

const NOTES: Record<number, string> = {
  0: "Success",
  [-1]: "SIGN CHECK FAILED!",
  [-2]: "Incorrect parameter amount",
  [-3]: "Action not found",
  [-4]: "Already paid",
  [-5]: "Order does not exist",
  [-6]: "Transaction does not exist",
  [-7]: "Failed to update order",
  [-8]: "Error in request from click",
  [-9]: "Transaction cancelled",
};

export type ClickParams = Record<string, string>;

/** Click so'rovini o'qiydi (odatda application/x-www-form-urlencoded). */
export async function readClickParams(req: NextRequest): Promise<ClickParams> {
  const text = await req.text();
  if ((req.headers.get("content-type") || "").includes("application/json")) {
    try {
      const json = JSON.parse(text) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(json).map(([k, v]) => [k, v == null ? "" : String(v)]));
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(text));
}

/**
 * Imzo tekshiruvi:
 *   prepare:  md5(click_trans_id + service_id + SECRET_KEY + merchant_trans_id + amount + action + sign_time)
 *   complete: md5(click_trans_id + service_id + SECRET_KEY + merchant_trans_id + merchant_prepare_id + amount + action + sign_time)
 */
export async function verifyClickSign(p: ClickParams, withPrepareId: boolean) {
  const cfg = await clickConfig();
  if (!cfg || !p.sign_string || p.service_id !== cfg.serviceId) return false;
  const expected = md5(
    p.click_trans_id +
      p.service_id +
      cfg.secretKey +
      p.merchant_trans_id +
      (withPrepareId ? p.merchant_prepare_id : "") +
      p.amount +
      p.action +
      p.sign_time
  );
  return safeEqual(expected, p.sign_string.toLowerCase());
}

export function hasFields(p: ClickParams, fields: string[]) {
  return fields.every((f) => typeof p[f] === "string" && p[f] !== "");
}

export function clickReply(p: ClickParams, error: number, extra: Record<string, string | number> = {}) {
  return NextResponse.json({
    click_trans_id: p.click_trans_id ? Number(p.click_trans_id) || p.click_trans_id : null,
    merchant_trans_id: p.merchant_trans_id ?? null,
    ...extra,
    error,
    error_note: NOTES[error] ?? "Error",
  });
}
