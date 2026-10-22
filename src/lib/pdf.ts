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
