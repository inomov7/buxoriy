// Serverless build (Vercel / Netlify): Prisma client → bazaga jadvallarni qo‘llash (prisma db push) → Next build.
// Baza ulanishi: to‘g‘ridan-to‘g‘ri (pooler'siz) manzil afzal — Neon/Vercel integratsiyasi DATABASE_URL_UNPOOLED,
// Netlify DB esa NETLIFY_DATABASE_URL_UNPOOLED beradi.
// Ma'lumot o‘chishi mumkin bo‘lgan o‘zgarishda db push to‘xtaydi va build xato beradi (ma'lumot himoyasi).
// AUTO_DB_PUSH=0 — avtomatik qo‘llashni o‘chirish. SEED_PASSWORD — bo‘sh bazada boshlang‘ich hisoblar paroli.
import { execSync } from "node:child_process";

const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });

run("npx prisma generate");
const direct =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.NETLIFY_DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DIRECT_DATABASE_URL ||
  process.env.DATABASE_URL ||
  process.env.NETLIFY_DATABASE_URL;
if (process.env.AUTO_DB_PUSH !== "0" && direct) {
  console.log("▶ prisma db push (baza sxemasi)");
  run("npx prisma db push --skip-generate", { DATABASE_URL: direct });

  // Birinchi deploy: baza bo‘sh va SEED_PASSWORD berilgan bo‘lsa — boshlang‘ich hisoblar (Creator, admin, operatorlar)
  // shu parol bilan yaratiladi. Bazada kamida bitta foydalanuvchi bo‘lsa hech narsa qilinmaydi.
  if (process.env.SEED_PASSWORD) {
    const { PrismaClient } = await import("@prisma/client");
    const db = new PrismaClient({ datasources: { db: { url: direct } } });
    const users = await db.user.count().finally(() => db.$disconnect());
    if (users === 0) {
      console.log("▶ bo‘sh baza — boshlang‘ich hisoblar yaratilmoqda (SEED_PASSWORD)");
      run("npx tsx prisma/seed.ts", { DATABASE_URL: direct, NODE_ENV: "production" });
    } else {
      console.log("▶ bazada foydalanuvchilar bor — seed o‘tkazib yuborildi");
    }
  }
} else {
  console.log("▶ prisma db push o‘tkazib yuborildi (AUTO_DB_PUSH=0 yoki DATABASE_URL yo‘q)");
}
run("npx next build");
