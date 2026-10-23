/** Ijara tariflari: o‘quvchilar chegarasi va oylik narx (so‘m). Creator markaz uchun o‘zgartirishi mumkin. */
export const PLANS = {
  START: { label: "Start", maxStudents: 100, monthlyPrice: 349_000 },
  STANDARD: { label: "Standart", maxStudents: 300, monthlyPrice: 690_000 },
  PRO: { label: "Pro", maxStudents: 1_000, monthlyPrice: 1_290_000 },
  PREMIUM: { label: "Premium", maxStudents: 100_000, monthlyPrice: 2_390_000 },
} as const;

export type PlanId = keyof typeof PLANS;

export const isPlanId = (v: unknown): v is PlanId => typeof v === "string" && v in PLANS;
