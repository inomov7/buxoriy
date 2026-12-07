# Edu CRM — Vercel’ga joylash (bepul tarif)

Kerak bo‘ladigan bepul hisoblar: **GitHub**, **Vercel**, **Neon** (PostgreSQL — Vercel ichidan ulanadi), **cron-job.org**.

> Muhim:
> - Vercel Hobby (bepul) tarifi shartlarda **notijorat** loyihalar uchun deb yozilgan. Tijorat ishlatilsa Vercel Pro ($20/oy) talab qilishi mumkin.
> - Neon va Vercel serverlari chet elda (Frankfurt). O‘quvchilar shaxsiy ma’lumotlarini O‘zbekistonda saqlash talabini hisobga oling.

## 1. Kodni GitHub’ga yuklash

`.env` fayli git’ga tushmaydi (`.gitignore` da). Baza ham git’ga yuklanmaydi — u Neon’da bo‘ladi.

## 2. Vercel’da loyiha

1. vercel.com → **Add New → Project** → GitHub repozitoriyni tanlang → Framework: **Next.js** (o‘zi aniqlaydi).
2. Hali **Deploy** bosmang — avval baza va sozlamalar.

## 3. Ma’lumotlar bazasi (Neon) va fayllar (Blob)

Vercel loyiha → **Storage**:
- **Create Database → Neon (Postgres)** → region **Frankfurt (eu-central-1)** → loyihaga ulang.
  `DATABASE_URL` va `DATABASE_URL_UNPOOLED` o‘zgaruvchilari avtomatik qo‘shiladi.
- **Create → Blob** → loyihaga ulang. `BLOB_READ_WRITE_TOKEN` avtomatik qo‘shiladi (chat rasmlari, ovozli xabarlar, logo, taqdimotlar).

## 4. Muhit o‘zgaruvchilari (Settings → Environment Variables)

| O‘zgaruvchi | Qiymat |
|---|---|
| `JWT_SECRET` | 64 belgili tasodifiy qator (`openssl rand -hex 32`) |
| `SETTINGS_ENCRYPTION_KEY` | 64 belgili tasodifiy qator — **keyin o‘zgartirmang** (kalitlar shu bilan shifrlangan) |
| `CRON_SECRET` | tasodifiy qator (cron va monitoring kaliti) |
| `PUBLIC_BASE_URL` | `https://<loyiha>.vercel.app` yoki o‘z domeningiz |
| `NEXT_PUBLIC_APP_URL` | xuddi shu manzil |

> **Kalitlarsiz ham ishlaydi.** `JWT_SECRET` / `SETTINGS_ENCRYPTION_KEY` qo‘yilmasa, ilova sirni baza manzilidagi paroldan
> oladi (`src/lib/app-secret.ts`). Cheklov: Neon’da baza paroli almashtirilsa — hamma qayta kiradi va integratsiya
> tokenlari (Meta, Telegram…) qayta kiritiladi. Shuning uchun imkon bo‘lganda ikkala kalitni qo‘ying (bir marta, boshida).
> `CRON_SECRET` siz Vercel Cron ishlamaydi (kunlik vazifalar) — uni ham qo‘ygan ma’qul.
>
> **Birinchi admin:** bazada foydalanuvchi yo‘q bo‘lsa, saytni ochganda **/setup** sahifasi chiqadi — markaz nomi,
> telefon va parolni kiritasiz. Birinchi admin yaratilgach sahifa butunlay yopiladi. Deploy’dan keyin darhol oching.

Ixtiyoriy: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET` (kunlik hisobot, zaxira, eslatmalar),
`ESKIZ_EMAIL`, `ESKIZ_PASSWORD` (SMS), `META_*` (Instagram/Facebook), LiveKit, Click/Payme.

`TZ` ni qo‘ymang — Vercel ruxsat bermaydi; ilova o‘zi Toshkent vaqtida ishlaydi (`APP_TIMEZONE` bilan o‘zgartirish mumkin).

## 5. Deploy

**Deploy** ni bosing. Build vaqtida `scripts/vercel-build.mjs`:
1. Prisma klientini yaratadi,
2. bazada jadvallarni yaratadi/yangilaydi (`prisma db push`) — ma’lumot o‘chishi mumkin bo‘lgan o‘zgarishda **to‘xtaydi** (himoya),
3. Next.js’ni build qiladi.

Keyingi har `git push` — avtomatik yangilanish (baza sxemasi ham).

## 6. Birinchi foydalanuvchilar (seed) yoki eski ma’lumotlarni ko‘chirish

**Yangi bo‘sh baza** — kompyuteringizda (Neon’dagi `DATABASE_URL_UNPOOLED` qiymati bilan):

```bash
DATABASE_URL="<DATABASE_URL_UNPOOLED>" SEED_PASSWORD="KuchliParol123!" NODE_ENV=production npm run db:seed
```

**Hozirgi lokal bazani ko‘chirish** (lokal Docker’dagi ma’lumotlar Neon’ga):

```bash
docker exec edu_crm_postgres pg_dump -U postgres -d edu_crm -Fc --no-owner --no-acl > edu_crm.dump
```

```bash
pg_restore --no-owner --no-acl --clean --if-exists -d "<DATABASE_URL_UNPOOLED>" edu_crm.dump
```

## 7. Cron (eslatmalar, Meta sinxroni, qayta murojaat, kunlik hisobot…) — **majburiy**

Vercel’da doimiy server yo‘q, shuning uchun vazifalarni tashqaridan har daqiqada “uyg‘otish” kerak.
`vercel.json` dagi kunlik Vercel Cron faqat zaxira (bepul tarifda kuniga 1 marta).

cron-job.org → **Create cronjob**:
- URL: `https://<domen>/api/v1/cron/reminders`
- Schedule: **Every minute**
- Advanced → Request method: **GET**, Headers: `x-cron-secret` = `<CRON_SECRET>`

Tekshirish: `curl -H "x-health-key: <CRON_SECRET>" https://<domen>/api/v1/health` → `"cron":{"ok":true,…}`.

## 8. Webhook manzillari

Telegram bot, Meta (Instagram/Facebook), TikTok, IP-telefoniya webhook’lari — CRM → **Sozlamalar → API havolalari va kalitlar**
sahifasidagi manzillar (`PUBLIC_BASE_URL` asosida). Domen o‘zgarsa — ularni ham yangilang.

## 9. Telefonda ishlash

Operatorlar telefonda CRM’ni ochib, brauzer menyusidan **“Bosh ekranga qo‘shish”** ni bosadi — CRM alohida ilova kabi
(manzil satrisiz) ochiladi. Pastki menyu: Leadlar, Direct, Qayta aloqa, Qo‘ng‘iroqlar, Menyu.
Yangi lid kelganda ekranda xabar va ovozli signal chiqadi (sahifa ochiq bo‘lsa; kompyuterda — brauzer bildirishnomasi ham).

## 10. Zaxira nusxa

- Neon o‘zi saqlaydi (bepul tarifda qisqa muddatli tiklash).
- CRM → **Sozlamalar → Ma’lumotlar va zaxira nusxa**: Excel, to‘liq zaxira (JSON) va **har kuni Telegram’ga avtomatik zaxira**.
  Tavsiya: avtomatik Telegram zaxirasini yoqing.

## Bepul tarif cheklovlari

| Narsa | Cheklov |
|---|---|
| Bitta yuklanadigan fayl | ~4 MB (Vercel so‘rov chegarasi) |
| Bitta so‘rov vaqti | 60 soniya (cron va katta eksportlar shunga sig‘ishi kerak) |
| Neon baza | 0.5 GB |
| Blob fayllar | ~1 GB |
| Real vaqt | har 5 soniyada yengil “puls” so‘rovi (faqat faol oyna) — ko‘p operator bo‘lsa Vercel limitlariga qarang |

Limitlardan oshsa — Vercel Pro yoki VPS (`deploy/README.md`, Docker bilan) ga o‘tish mumkin; kod ikkalasida ham ishlaydi.
