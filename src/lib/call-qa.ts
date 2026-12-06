/**
 * Operator qo‘ng‘iroqlarini baholash: super admin yozuvni tinglaydi va mezonlar bo‘yicha belgilaydi
 * (0 — yo‘q, 1 — qisman, 2 — to‘liq). Ball = vaznli yig‘indi / maksimum × 100. Operator KPI'ga o‘rtacha ball tushadi.
 */

export interface QaCriterion {
  key: string;
  label: string;
  weight: number;
}

export const DEFAULT_QA_CRITERIA: QaCriterion[] = [
  { key: "greet", label: "Salomlashdi, o‘zini va markazni tanishtirdi", weight: 1 },
  { key: "needs", label: "Ehtiyojni aniqladi (maqsad, daraja, qulay vaqt)", weight: 2 },
  { key: "offer", label: "Kursni mijoz ehtiyojiga bog‘lab taqdim etdi", weight: 2 },
  { key: "objection", label: "E’tirozlarga (narx, vaqt, masofa) to‘g‘ri javob berdi", weight: 2 },
  { key: "next", label: "Keyingi qadamni aniq belgiladi (sinov darsi / to‘lov sanasi)", weight: 2 },
  { key: "tone", label: "Muloyim, aniq va ishonchli gapirdi", weight: 1 },
];

export const DEFAULT_SALES_SCRIPT = `1. Salomlashish: «Assalomu alaykum, {ism}! Men {markaz}dan [ismingiz]. Arizangiz bo‘yicha qo‘ng‘iroq qilyapman, 2 daqiqa vaqtingiz bormi?»
2. Ehtiyoj: Nima uchun o‘qimoqchisiz? (imtihon, ish, chet el) · Hozirgi darajangiz? · Qaysi vaqt qulay — ertalab / kechqurun?
3. Taklif: ehtiyojga mos guruhni ayting — ustoz, dars vaqti, natija (masalan «3 oyda B1»).
4. E’tirozlar:
   • «Qimmat» → oyiga emas, natijaga hisoblang; bo‘lib to‘lash bor.
   • «O‘ylab ko‘raman» → nima sizni o‘ylantiryapti? Bepul sinov darsiga yozib qo‘yay — ko‘rib qaror qilasiz.
   • «Uzoq» → onlayn / yaqin filial bor.
5. Yakun: sinov darsi kuni va vaqtini kelishing, manzilni SMS’da yuboring.`;

export function parseCriteria(raw: unknown): QaCriterion[] {
  if (!Array.isArray(raw)) return DEFAULT_QA_CRITERIA;
  const out = raw.flatMap((r): QaCriterion[] => {
    if (!r || typeof r !== "object") return [];
    const x = r as Record<string, unknown>;
    const label = typeof x.label === "string" ? x.label.trim().slice(0, 120) : "";
    const key = typeof x.key === "string" && /^[\w-]{1,30}$/.test(x.key) ? x.key : "";
    const weight = Number(x.weight);
    if (!label || !key || !Number.isInteger(weight) || weight < 1 || weight > 5) return [];
    return [{ key, label, weight }];
  });
  return out.length ? out.slice(0, 15) : DEFAULT_QA_CRITERIA;
}

/** Ballar (0/1/2) → 0–100. Mezonda baho bo‘lmasa — 0 hisoblanadi. */
export function qaScore(criteria: QaCriterion[], scores: Record<string, number>) {
  const max = criteria.reduce((a, c) => a + c.weight * 2, 0);
  if (!max) return 0;
  const got = criteria.reduce((a, c) => a + c.weight * Math.min(2, Math.max(0, Math.round(Number(scores[c.key]) || 0))), 0);
  return Math.round((got / max) * 100);
}
