"use client";

import { api } from "@/components/growth/common";

/**
 * Brauzer softfoni bilan CRM sahifalari o‘rtasidagi umumiy holat.
 *
 * Qo‘ng‘iroq har doim ATS API orqali boshlanadi (`call/now`, chiquvchi raqam — `gate_to`):
 * ATS avval xodimning ichki raqamini (brauzerdagi softfonni) chaqiradi, softfon buni o‘zi ko‘taradi, so‘ng mijozga ulanadi.
 * Softfon bitta oynada ishlaydi — boshqa oynadan qo‘ng‘iroq boshlansa, BroadcastChannel orqali o‘sha oynaga xabar beriladi.
 */
const TRUNK_KEY = "crm.telephony.trunk";
export const PENDING_EVENT = "crm:softphone-pending";

export const softphoneChannel: BroadcastChannel | null =
  typeof window !== "undefined" && "BroadcastChannel" in window ? new BroadcastChannel("crm-softphone") : null;

export function selectedTrunk(): string | null {
  try {
    return localStorage.getItem(TRUNK_KEY) || null;
  } catch {
    return null;
  }
}

export function setSelectedTrunk(trunk: string | null) {
  try {
    if (trunk) localStorage.setItem(TRUNK_KEY, trunk);
    else localStorage.removeItem(TRUNK_KEY);
  } catch {
    // Brauzer xotirasi yopiq — tanlov faqat shu sahifada qoladi
  }
}

/** Mijozga qo‘ng‘iroq: softfon (qaysi oynada bo‘lmasin) keyingi ATS chaqiruvini avtomatik ko‘taradi. */
export async function startCall(phone: string) {
  const notice = { type: "pending", phone, at: Date.now() };
  softphoneChannel?.postMessage(notice);
  window.dispatchEvent(new CustomEvent(PENDING_EVENT, { detail: notice }));
  return api<{ ok: boolean; uuid: string | null }>("/api/v1/telephony/call", {
    method: "POST",
    json: { phone, trunk: selectedTrunk() },
  });
}
