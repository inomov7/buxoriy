# Edu CRM — Netlify’ga joylash

Kerak: **GitHub** hisob (kod), **Netlify** hisob, PostgreSQL baza (**Netlify DB** yoki **Neon** — bepul tarifi bor).

> Muhim:
> - Netlify va Neon serverlari chet elda. O‘quvchilar shaxsiy ma’lumotlarini O‘zbekistonda saqlash talabini hisobga oling.
> - Netlify bepul tarifida funksiya chaqiruvlari va ishlash vaqti cheklangan. CRM’dagi real vaqt (har bir ochiq oyna bir necha
>   soniyada kichik so‘rov yuboradi) va har daqiqalik cron shu limitdan sarflaydi — pastdagi «Limitlar» bo‘limiga qarang.

## 1. Kod

Repozitoriy GitHub’da bo‘lsin. `.env` git’ga tushmaydi; baza ham git’da emas — u Netlify DB / Neon’da.

## 2. Netlify’da sayt

Netlify → **Add new site → Import an existing project** → GitHub → repozitoriy.
Build sozlamalari `netlify.toml` dan avtomatik olinadi (`npm run deploy-build`, Node 22). Hali deploy qilmang.

## 3. Ma’lumotlar bazasi

> **Region muhim:** Netlify funksiyalari standart holatda AQShda — **US East (Ohio)** da ishlaydi. Baza ham shu yerda bo‘lsin,
> aks holda har so‘rov okeanni kesib o‘tadi va CRM sekinlashadi (sahifa bir necha soniya ochiladi).

**A) Netlify DB (eng oson):** Site → **Extensions → Neon** → bazani yarating (funksiyalar bilan bir regionda yaratiladi).
`NETLIFY_DATABASE_URL` va `NETLIFY_DATABASE_URL_UNPOOLED` o‘zi qo‘shiladi — CRM ularni o‘zi taniydi.

**B) Neon qo‘lda:** neon.tech → loyiha: region **AWS US East 2 (Ohio)**, Postgres versiyasi **16** → ikki manzilni nusxalang:
- `DATABASE_URL` — **pooled** manzil (`-pooler` bor),
- `DATABASE_URL_UNPOOLED` — oddiy (pooler’siz) manzil.

## 4. Muhit o‘zgaruvchilari (Site configuration → Environment variables)

| O‘zgaruvchi | Qiymat |
|---|---|
| `JWT_SECRET` | 64 belgili tasodifiy qator (`openssl rand -hex 32`) |
| `SETTINGS_ENCRYPTION_KEY` | 64 belgili tasodifiy qator — **keyin o‘zgartirmang** |
| `CRON_SECRET` | tasodifiy qator (cron va monitoring kaliti) |
| `PUBLIC_BASE_URL` | `https://<sayt>.netlify.app` yoki o‘z domeningiz |
| `NEXT_PUBLIC_APP_URL` | xuddi shu manzil |
| `NEXT_PUBLIC_PULSE_SECONDS` | `15` (real vaqt so‘rovlari oralig‘i — bepul tarifda limitni tejaydi) |

Ixtiyoriy: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `ESKIZ_EMAIL`, `ESKIZ_PASSWORD`, `META_*`, LiveKit, Click/Payme.
`TZ` shart emas — ilova o‘zi Toshkent vaqtida ishlaydi.

## 5. Deploy

**Deploy site**. Build vaqtida `scripts/deploy-build.mjs`: Prisma klienti → bazada jadvallar (`prisma db push`, ma’lumot
o‘chishi mumkin bo‘lgan o‘zgarishda **to‘xtaydi**) → Next build. Keyingi har `git push` — avtomatik yangilanish.

## 6. Birinchi foydalanuvchilar yoki eski ma’lumotlarni ko‘chirish

Bo‘sh baza — kompyuteringizda (pooler’siz manzil bilan):

```bash
DATABASE_URL="<UNPOOLED manzil>" SEED_PASSWORD="KuchliParol123!" NODE_ENV=production npm run db:seed
```

Hozirgi lokal ma’lumotlarni ko‘chirish (birinchi deploy’dan **keyin** — jadvallar yaratilgan bo‘ladi). Ikkala buyruq
lokal Docker konteyneri ichida ishlaydi (kompyuterga Postgres o‘rnatish shart emas):

```bash
docker exec edu_crm_postgres pg_dump -U postgres -d edu_crm -Fc --no-owner --no-acl -f /tmp/edu_crm.dump
```

```bash
docker exec edu_crm_postgres pg_restore --no-owner --no-acl --clean --if-exists -d "<UNPOOLED manzil>" /tmp/edu_crm.dump
```

Neon manzili pooler’siz (`-pooler` siz) va `?sslmode=require` bilan bo‘lsin.

## 7. Cron (avtomatik vazifalar)

Qo‘shimcha sozlash shart emas: `netlify/functions/crm-cron.mjs` — Netlify’ning rejalashtirilgan funksiyasi
(faqat asosiy — production deploy’da). Kerak: `CRON_SECRET`.
- ish vaqtida (`CRON_ACTIVE_HOURS`, standart `8-22`, Toshkent) — **har daqiqada**;
- kechasi — **har 30 daqiqada** (`CRON_NIGHT_EVERY`): baza uxlaydi va bepul hisoblash soatlari tejaladi.

Tekshirish: `curl -H "x-health-key: <CRON_SECRET>" https://<domen>/api/v1/health` → `"cron":{"ok":true,…}`.

## 8. Fayllar

Chat rasmlari, ovozli xabarlar, logo, taqdimotlar — **Netlify Blobs** da (avtomatik, sozlash shart emas).
Bitta fayl 4 MB gacha (serverless so‘rov chegarasi).

## 9. Lid API manzillari (target, sayt, Zapier…)

CRM → **Sozlamalar** (yoki Integratsiyalar) → **Lid API manzillari**: xohlagancha manzil yarating — har biri o‘z nomi,
manbasi (Instagram, Facebook, TikTok, sayt…) va kursi bilan. Manzilni reklama xizmati / Zapier / sayt formasiga qo‘ying.
Meta, TikTok va Telegram webhook manzillari — **Sozlamalar → API havolalari va kalitlar**.

## 10. Telefonda ishlash

Operatorlar CRM’ni telefonda ochib, brauzer menyusidan **«Bosh ekranga qo‘shish»** ni bosadi.

## Ma’lumotlar bazasi limitlari (Neon bepul tarifi)

- **1 GB** joy — bitta markaz uchun bir necha yilga yetadi.
- **Oyiga 100 CU-soat** hisoblash. Baza 5 daqiqa so‘rovsiz qolsa uxlaydi (soat sarflanmaydi), keyingi so‘rovda
  ~0,5–1 soniyada uyg‘onadi.
- CRM ochiq turgan vaqt (operatorlar ishlayotganda) baza uyg‘oq bo‘ladi: kuniga ~12 soat ish ≈ oyiga ~90 CU-soat —
  limitga yaqin. Ko‘p operator yoki kechayu kunduz ishlash bo‘lsa — Neon **Launch** tarifiga o‘ting (to‘lov ishlatilgan soatga qarab).
- **Uptime monitoringni** (UptimeRobot va h.k.) 5 daqiqada emas, **30 daqiqada** bir qo‘ying — aks holda baza hech qachon uxlamaydi.

## Limitlar va eslatmalar

| Narsa | Holat |
|---|---|
| Bitta so‘rov vaqti | Netlify funksiyasi standart 10 s (Pro’da ko‘proq). Katta eksport/zaxira uchun «Telegram’ga yuborish» dan foydalaning |
| Fayl hajmi | 4 MB gacha |
| Zaxira nusxa | `pg_dump` yo‘q — Sozlamalar → «Ma’lumotlar va zaxira»: Excel, JSON va har kuni Telegram’ga avtomatik zaxira |
| Real vaqt | har `NEXT_PUBLIC_PULSE_SECONDS` soniyada bitta kichik so‘rov (faol oynada); ko‘p operator bo‘lsa limitni kuzating |
| Next.js versiyasi | Next 16 — Netlify adapteri qo‘llab-quvvatlashini birinchi deploy’da tekshiring (Deploy preview) |

Limitlar yetmasa — VPS (`deploy/README.md`, Docker) ga o‘tish mumkin; kod ikkalasida ham ishlaydi.
