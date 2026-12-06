/**
 * Server xatosini foydalanuvchiga tushunarli (lekin maxfiy ma’lumotsiz) sababga aylantiradi —
 * ayniqsa birinchi deploy’da (Netlify/Vercel) sozlash xatolarini topish uchun.
 */
export function serverErrorReason(error: unknown): string {
  const e = error as { name?: string; code?: string; message?: string } | null;
  const name = e?.name ?? "";
  const code = e?.code ?? "";
  const msg = e?.message ?? "";

  if (/JWT_SECRET/.test(msg)) return "Server sozlanmagan: JWT_SECRET muhit o‘zgaruvchisi yo‘q yoki 32 belgidan qisqa";
  if (code === "P2021" || code === "P2022" || /does not exist in the current database/.test(msg))
    return "Bazada jadvallar yo‘q yoki eskirgan — deploy vaqtida «prisma db push» bajarilmagan";
  if (
    name === "PrismaClientInitializationError" ||
    /Environment variable not found: DATABASE_URL|Can't reach database server|P1001|P1000|P1013|authentication failed/i.test(msg) ||
    ["P1000", "P1001", "P1002", "P1013", "P1017"].includes(code)
  )
    return "Ma’lumotlar bazasiga ulanib bo‘lmadi — DATABASE_URL (yoki NETLIFY_DATABASE_URL) ni tekshiring";
  if (/Query engine library|libquery_engine|binaryTargets/i.test(msg))
    return "Prisma dvigateli topilmadi — loyihani qayta deploy qiling (Clear cache and deploy)";
  return "Serverda xatolik yuz berdi";
}
