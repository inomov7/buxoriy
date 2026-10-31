import { prisma } from "@/lib/db";
import { getCenterSettings } from "@/lib/center";

/** Chegirmalar yig‘indisi shundan oshmaydi (xato kiritilgan foizdan himoya). */
export const MAX_DISCOUNT = 90;

export interface Quote {
  months: number;
  /** Chegirmasiz narx: tarif narxi yoki kurs oylik narxi × oylar */
  base: number;
  personalPercent: number;
  siblingPercent: number;
  discountPercent: number;
  discount: number;
  total: number;
  tariffName: string | null;
}

/** Narx hisobi: tarif (butun davr narxi) yoki kurs narxi × oylar, so‘ng shaxsiy + oilaviy chegirma. */
export function computeQuote(input: {
  coursePrice: number;
  months: number;
  tariff?: { name: string; months: number; price: number } | null;
  personalPercent: number;
  siblingPercent: number;
}): Quote {
  const months = input.tariff ? input.tariff.months : Math.min(Math.max(Math.round(input.months) || 1, 1), 12);
  const base = input.tariff ? input.tariff.price : input.coursePrice * months;
  const discountPercent = Math.min(Math.max(input.personalPercent, 0) + Math.max(input.siblingPercent, 0), MAX_DISCOUNT);
  const discount = Math.round((base * discountPercent) / 100 / 1000) * 1000; // so‘mni minglarga yaxlitlash
  return {
    months,
    base,
    personalPercent: input.personalPercent,
    siblingPercent: input.siblingPercent,
    discountPercent,
    discount,
    total: Math.max(base - discount, 0),
    tariffName: input.tariff?.name ?? null,
  };
}

/** O‘quvchi oilaviy chegirmaga loyiqmi: shu ota-ona raqamiga bog‘langan boshqa faol o‘quvchi bor. */
export async function hasActiveSibling(studentId: string, parentPhone: string | null) {
  if (!parentPhone) return false;
  const other = await prisma.student.findFirst({
    where: { id: { not: studentId }, parentPhone, user: { isActive: true } },
    select: { id: true },
  });
  return !!other;
}

/** Server tomonida: o‘quvchi + kurs + (tarif | oylar) → yakuniy narx. */
export async function quoteFor(studentId: string, courseId: string, opts: { tariffId?: string | null; months?: number }) {
  const [student, course, settings] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { id: true, parentPhone: true, discountPercent: true } }),
    prisma.course.findUnique({ where: { id: courseId }, select: { id: true, price: true } }),
    getCenterSettings(),
  ]);
  if (!student || !course) return null;
  const tariff = opts.tariffId
    ? await prisma.courseTariff.findFirst({ where: { id: opts.tariffId, courseId, isActive: true }, select: { name: true, months: true, price: true } })
    : null;
  if (opts.tariffId && !tariff) return null;
  const sibling = settings.siblingDiscountPercent > 0 && (await hasActiveSibling(student.id, student.parentPhone));
  return computeQuote({
    coursePrice: course.price,
    months: opts.months ?? 1,
    tariff,
    personalPercent: student.discountPercent,
    siblingPercent: sibling ? settings.siblingDiscountPercent : 0,
  });
}
