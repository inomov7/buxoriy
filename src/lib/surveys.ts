/** NPS = tavsiya qiluvchilar (9–10) % − tanqidchilar (0–6) %. */
export function npsOf(scores: number[]) {
  if (!scores.length) return null;
  const promoters = scores.filter((s) => s >= 9).length;
  const detractors = scores.filter((s) => s <= 6).length;
  return Math.round(((promoters - detractors) / scores.length) * 100);
}
