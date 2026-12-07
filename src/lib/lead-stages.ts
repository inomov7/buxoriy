/** Admin qo‘shadigan lid bosqichlari — umumiy (server va brauzer) ta’riflar. */

/** Kanban’dagi asosiy ustunlar — maxsus bosqich shulardan birining ortidan qo‘yiladi va holati shunga teng bo‘ladi. */
export const STAGE_BASES = [
  { status: "NEW", label: "Yangi" },
  { status: "FIRST_CALL", label: "Birinchi qo'ng'iroq" },
  { status: "CALLBACK", label: "Qayta aloqa" },
  { status: "THINKING", label: "O'ylamoqda" },
  { status: "TRIAL_LESSON", label: "Sinov darsi" },
  { status: "TRIAL_ATTENDED", label: "Darsga keldi" },
  { status: "PAYMENT_PENDING", label: "To'lov kutilmoqda" },
  { status: "PAID", label: "To'lov qildi" },
] as const;

export type StageBase = (typeof STAGE_BASES)[number]["status"];

export const STAGE_COLORS = ["slate", "blue", "violet", "pink", "amber", "lime", "emerald", "cyan", "orange", "rose"] as const;
export type StageColor = (typeof STAGE_COLORS)[number];

export interface LeadStageDto {
  id: string;
  name: string;
  color: StageColor;
  afterStatus: StageBase;
  order: number;
  leadCount?: number;
}

/** Tailwind sinflari to‘liq yozilgan — JIT ularni topishi uchun. */
export const STAGE_STYLE: Record<StageColor, { color: string; borderColor: string; badgeBg: string; dot: string }> = {
  slate: { color: "from-slate-500/10 to-slate-500/5", borderColor: "border-t-slate-500", badgeBg: "bg-slate-100 text-slate-700 dark:bg-slate-900/40 dark:text-slate-300", dot: "bg-slate-500" },
  blue: { color: "from-blue-500/10 to-blue-500/5", borderColor: "border-t-blue-500", badgeBg: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400", dot: "bg-blue-500" },
  violet: { color: "from-violet-500/10 to-violet-500/5", borderColor: "border-t-violet-500", badgeBg: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-400", dot: "bg-violet-500" },
  pink: { color: "from-pink-500/10 to-pink-500/5", borderColor: "border-t-pink-500", badgeBg: "bg-pink-50 text-pink-700 dark:bg-pink-950/40 dark:text-pink-400", dot: "bg-pink-500" },
  amber: { color: "from-amber-500/10 to-amber-500/5", borderColor: "border-t-amber-500", badgeBg: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400", dot: "bg-amber-500" },
  lime: { color: "from-lime-500/10 to-lime-500/5", borderColor: "border-t-lime-500", badgeBg: "bg-lime-50 text-lime-700 dark:bg-lime-950/40 dark:text-lime-400", dot: "bg-lime-500" },
  emerald: { color: "from-emerald-500/10 to-emerald-500/5", borderColor: "border-t-emerald-500", badgeBg: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400", dot: "bg-emerald-500" },
  cyan: { color: "from-cyan-500/10 to-cyan-500/5", borderColor: "border-t-cyan-500", badgeBg: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-400", dot: "bg-cyan-500" },
  orange: { color: "from-orange-500/10 to-orange-500/5", borderColor: "border-t-orange-500", badgeBg: "bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400", dot: "bg-orange-500" },
  rose: { color: "from-rose-500/10 to-rose-500/5", borderColor: "border-t-rose-500", badgeBg: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400", dot: "bg-rose-500" },
};

export const isStageBase = (v: unknown): v is StageBase => STAGE_BASES.some((b) => b.status === v);
export const isStageColor = (v: unknown): v is StageColor => (STAGE_COLORS as readonly string[]).includes(v as string);

/**
 * Kanban ustunlari: asosiy ustunlar + har bir asosiy ustundan keyin uning maxsus bosqichlari (order bo‘yicha).
 * Har ustunda `key` (asosiy — holat nomi, maxsus — "stage:<id>"), `status` (lid shu holatga o‘tadi) va `stageId`.
 */
export function withStages<C extends { status: string }>(
  base: C[],
  stages: LeadStageDto[],
  icon: C extends { icon: infer I } ? I : never
): (C & { key: string; stageId: string | null })[] {
  const out: (C & { key: string; stageId: string | null })[] = [];
  for (const col of base) {
    out.push({ ...col, key: col.status, stageId: null });
    for (const s of stages.filter((x) => x.afterStatus === col.status).sort((a, b) => a.order - b.order)) {
      out.push({ ...col, ...STAGE_STYLE[s.color], status: s.afterStatus, title: s.name, icon, key: `stage:${s.id}`, stageId: s.id } as C & { key: string; stageId: string | null });
    }
  }
  return out;
}
