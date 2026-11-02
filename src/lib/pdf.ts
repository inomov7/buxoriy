import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import type { MonthlyReport } from "@/lib/growth";

/**
 * Sertifikat va oylik hisobot PDF'lari (pdf-lib, standart Helvetica shrifti).
 * Standart shrift faqat lotin harflarini qo'llaydi — o'zbek lotin alifbosi uchun yetarli.
 */

const INK = rgb(0.08, 0.075, 0.094);
const VIOLET = rgb(0.48, 0.36, 0.94);
const MUTED = rgb(0.45, 0.45, 0.5);

/** Standart shrift kodlay olmaydigan belgilarni almashtiradi (emoji, ʻ, kirill...). */
function safe(text: string) {
  return text
    .replace(/[ʻʼ‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E -ÿ–—•]/g, "");
}

function centered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = INK) {
  const t = safe(text);
  const w = font.widthOfTextAtSize(t, size);
  page.drawText(t, { x: (page.getWidth() - w) / 2, y, size, font, color });
}

export async function certificatePdf(opts: {
  number: string;
  studentName: string;
  courseName: string;
  level?: string | null;
  score?: number | null;
  issuedAt: Date;
  centerName: string;
  verifyUrl: string;
}) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Sertifikat ${opts.number}`);
  const page = doc.addPage([842, 595]); // A4 albom
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();

  page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.97, 0.96, 1) });
  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: VIOLET, borderWidth: 3 });
  page.drawRectangle({ x: 34, y: 34, width: width - 68, height: height - 68, borderColor: rgb(1, 0.77, 0.42), borderWidth: 1 });

  centered(page, opts.centerName.toUpperCase(), height - 90, bold, 16, VIOLET);
  centered(page, "SERTIFIKAT", height - 150, bold, 44);
  centered(page, "Ushbu sertifikat", height - 200, regular, 14, MUTED);
  centered(page, opts.studentName, height - 250, bold, 32);
  centered(page, `"${opts.courseName}" kursini muvaffaqiyatli tamomlaganini tasdiqlaydi`, height - 290, regular, 15);
  const extra = [opts.level ? `Daraja: ${opts.level}` : null, opts.score != null ? `Natija: ${opts.score}%` : null]
    .filter(Boolean)
    .join("   •   ");
  if (extra) centered(page, extra, height - 320, bold, 14, VIOLET);

  const date = opts.issuedAt.toLocaleDateString("ru-RU");
  page.drawText(safe(`Berilgan sana: ${date}`), { x: 70, y: 90, size: 12, font: regular, color: MUTED });
  page.drawText(safe(`Raqam: ${opts.number}`), { x: 70, y: 70, size: 12, font: bold, color: INK });

  const qr = await QRCode.toBuffer(opts.verifyUrl, { margin: 1, width: 240, color: { dark: "#141318", light: "#FFFFFF" } });
  const qrImage = await doc.embedPng(qr);
  page.drawImage(qrImage, { x: width - 170, y: 60, width: 100, height: 100 });
  page.drawText("Tekshirish uchun skanerlang", { x: width - 190, y: 46, size: 9, font: regular, color: MUTED });

  return doc.save();
}

export async function monthlyReportPdf(r: MonthlyReport, centerName: string) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Hisobot ${r.month}`);
  const page = doc.addPage([595, 842]);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();

  page.drawRectangle({ x: 0, y: height - 130, width, height: 130, color: rgb(0.73, 0.65, 0.97) });
  page.drawText(safe(centerName), { x: 40, y: height - 55, size: 14, font: bold, color: INK });
  page.drawText(safe(`Oylik hisobot — ${r.month}`), { x: 40, y: height - 85, size: 24, font: bold, color: INK });
  page.drawText(safe(r.student.name), { x: 40, y: height - 110, size: 13, font: regular, color: INK });

  let y = height - 175;
  const row = (label: string, value: string) => {
    page.drawText(safe(label), { x: 40, y, size: 13, font: regular, color: MUTED });
    page.drawText(safe(value), { x: 300, y, size: 13, font: bold, color: INK });
    page.drawLine({ start: { x: 40, y: y - 10 }, end: { x: width - 40, y: y - 10 }, thickness: 0.5, color: rgb(0.88, 0.88, 0.92) });
    y -= 34;
  };
  const section = (title: string) => {
    y -= 6;
    page.drawText(safe(title), { x: 40, y, size: 15, font: bold, color: VIOLET });
    y -= 28;
  };

  section("Davomat");
  row("Darslar", `${r.attendance.present + r.attendance.late} / ${r.attendance.total}`);
  row("Davomat foizi", r.attendance.percent === null ? "—" : `${r.attendance.percent}%`);
  row("Kechikkan / qoldirgan", `${r.attendance.late} / ${r.attendance.absent}`);
  section("O'zlashtirish");
  row("O'rtacha baho", r.grades.average === null ? "—" : String(r.grades.average));
  row("Vazifalar", `${r.homework.submitted} / ${r.homework.assigned} topshirildi`);
  row("Vazifalar natijasi", r.homework.averagePercent === null ? "—" : `${r.homework.averagePercent}%`);
  section("Mustaqil mashq");
  row("Mashq kunlari", String(r.practice.days));
  row("Javoblar aniqligi", r.practice.accuracy === null ? "—" : `${r.practice.accuracy}%`);
  row("To'plangan ball", String(r.xp));

  page.drawText(safe(`Guruh: ${r.student.groups.join(", ") || "—"}`), { x: 40, y: 60, size: 10, font: regular, color: MUTED });
  page.drawText(safe(`Yaratilgan: ${new Date().toLocaleDateString("ru-RU")}`), { x: 40, y: 44, size: 10, font: regular, color: MUTED });
  return doc.save();
}

/** Matnni berilgan kenglikka bo‘lib chiqaradi (shartnoma bandlari uchun). */
function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number) {
  const out: string[] = [];
  for (const para of safe(text).split(/\n/)) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > maxWidth && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** To‘lov cheki (kvitansiya): markaz, chek raqami, o‘quvchi, kurs, summa, usul, sana. */
export async function receiptPdf(p: {
  centerName: string;
  centerPhone: string;
  receipt: string;
  student: string;
  course: string;
  amount: number;
  method: string;
  paidAt: Date;
  note: string | null;
  cashier: string | null;
  refunded: boolean;
}) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Chek ${p.receipt}`);
  const page = doc.addPage([298, 420]); // A6
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const { width, height } = page.getSize();
  centered(page, p.centerName, height - 40, bold, 14);
  if (p.centerPhone) centered(page, p.centerPhone, height - 56, regular, 9, MUTED);
  centered(page, "TO'LOV CHEKI", height - 84, bold, 12, VIOLET);
  centered(page, p.receipt, height - 100, regular, 9, MUTED);
  let y = height - 130;
  const row = (label: string, value: string) => {
    page.drawText(safe(label), { x: 20, y, size: 9, font: regular, color: MUTED });
    const v = safe(value);
    const lines = wrapLines(v, regular, 9, 150);
    lines.forEach((l, i) => page.drawText(l, { x: width - 20 - regular.widthOfTextAtSize(l, 9), y: y - i * 11, size: 9, font: regular, color: INK }));
    y -= 18 + (lines.length - 1) * 11;
  };
  row("O'quvchi", p.student);
  row("Kurs", p.course);
  row("Usul", p.method);
  row("Sana", p.paidAt.toLocaleString("ru-RU"));
  if (p.cashier) row("Qabul qildi", p.cashier);
  if (p.note) row("Izoh", p.note);
  y -= 6;
  page.drawLine({ start: { x: 20, y }, end: { x: width - 20, y }, thickness: 0.7, color: MUTED });
  y -= 26;
  page.drawText("JAMI", { x: 20, y, size: 13, font: bold, color: INK });
  const total = `${p.amount.toLocaleString("ru-RU").replace(/\s/g, " ")} so'm`;
  page.drawText(safe(total), { x: width - 20 - bold.widthOfTextAtSize(safe(total), 13), y, size: 13, font: bold, color: INK });
  if (p.refunded) centered(page, "QAYTARILGAN", y - 34, bold, 16, rgb(0.85, 0.15, 0.2));
  centered(page, "Rahmat! Chekni saqlab qo'ying.", 30, regular, 8, MUTED);
  return doc.save();
}

/** O‘quvchi bilan shartnoma: tomonlar, kurs, narx, shartlar va imzo joylari. */
export async function contractPdf(c: {
  centerName: string;
  centerAddress: string;
  centerPhone: string;
  number: string;
  student: string;
  studentPhone: string;
  parent: string | null;
  course: string;
  monthlyPrice: number;
  startDate: Date;
  terms: string;
}) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Shartnoma ${c.number}`);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  const width = 595;
  let y = 790;
  const ensure = (need: number) => {
    if (y - need < 60) {
      page = doc.addPage([595, 842]);
      y = 790;
    }
  };
  centered(page, `TA'LIM XIZMATLARI SHARTNOMASI № ${c.number}`, y, bold, 15);
  y -= 22;
  centered(page, `${c.startDate.toLocaleDateString("ru-RU")}`, y, regular, 10, MUTED);
  y -= 36;
  const para = (text: string, size = 10.5, font = regular) => {
    for (const line of wrapLines(text, font, size, width - 100)) {
      ensure(16);
      page.drawText(line, { x: 50, y, size, font, color: INK });
      y -= size + 5;
    }
    y -= 6;
  };
  para(
    `"${c.centerName}" (keyingi o'rinlarda — Markaz) bir tomondan va ${c.student}${c.parent ? ` (qonuniy vakili: ${c.parent})` : ""} ` +
      `(keyingi o'rinlarda — O'quvchi) ikkinchi tomondan quyidagilar haqida shartnoma tuzdilar:`
  );
  para("1. Shartnoma predmeti", 11.5, bold);
  para(`Markaz O'quvchiga "${c.course}" kursi bo'yicha ta'lim xizmatlarini ko'rsatadi, O'quvchi esa xizmat haqini o'z vaqtida to'laydi.`);
  para("2. Xizmat narxi va to'lov tartibi", 11.5, bold);
  para(`Oylik to'lov — ${c.monthlyPrice.toLocaleString("ru-RU")} so'm. To'lov har oy abonement tugashidan oldin amalga oshiriladi. To'lov cheki Markaz tizimida saqlanadi.`);
  para("3. Shartlar", 11.5, bold);
  para(c.terms);
  ensure(140);
  y -= 20;
  page.drawText("Markaz:", { x: 50, y, size: 11, font: bold, color: INK });
  page.drawText("O'quvchi / vakil:", { x: 320, y, size: 11, font: bold, color: INK });
  y -= 18;
  page.drawText(safe(c.centerName), { x: 50, y, size: 10, font: regular, color: INK });
  page.drawText(safe(c.parent ?? c.student), { x: 320, y, size: 10, font: regular, color: INK });
  y -= 14;
  if (c.centerAddress) page.drawText(safe(c.centerAddress), { x: 50, y, size: 9, font: regular, color: MUTED });
  page.drawText(safe(c.studentPhone), { x: 320, y, size: 9, font: regular, color: MUTED });
  y -= 14;
  if (c.centerPhone) page.drawText(safe(c.centerPhone), { x: 50, y, size: 9, font: regular, color: MUTED });
  y -= 40;
  page.drawText("Imzo: ____________________", { x: 50, y, size: 10, font: regular, color: INK });
  page.drawText("Imzo: ____________________", { x: 320, y, size: 10, font: regular, color: INK });
  return doc.save();
}

export const DEFAULT_CONTRACT_TERMS =
  "3.1. Darslar guruh jadvali bo'yicha o'tkaziladi; jadval o'zgarsa, O'quvchi ilova orqali xabardor qilinadi.\n" +
  "3.2. Uzrli sabab bilan (kasallik, safar) abonement Markaz roziligi bilan muzlatilishi mumkin.\n" +
  "3.3. O'quvchi aybi bilan qoldirilgan darslar uchun to'lov qaytarilmaydi.\n" +
  "3.4. Markaz aybi bilan o'tmagan darslar qayta o'tiladi yoki keyingi oy hisobiga o'tkaziladi.\n" +
  "3.5. Shartnoma imzolangan kundan kuchga kiradi va kurs tugaguncha amal qiladi.";
