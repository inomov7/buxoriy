# Edu CRM — serverga o‘rnatish (production)

Ubuntu 22.04/24.04 server, domen (masalan `crm.example.uz`) va uning DNS’i serverga yo‘naltirilgan bo‘lishi kerak.

## 1. Server tayyorlash

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2 nginx certbot python3-certbot-nginx git
sudo usermod -aG docker $USER   # keyin qayta kiring
```

## 2. Kod va sozlamalar

```bash
git clone <repo> edu-crm && cd edu-crm
cp .env.example .env
```

`.env` da **albatta** to‘ldiring:

| O‘zgaruvchi | Qiymat |
|---|---|
| `POSTGRES_PASSWORD` | kuchli parol (baza uchun) |
| `JWT_SECRET` | kamida 32 belgili tasodifiy qator (`openssl rand -hex 32`) |
| `SETTINGS_ENCRYPTION_KEY` | kamida 32 belgili tasodifiy qator — tokenlar shu bilan shifrlanadi, **o‘zgartirmang** |
| `PUBLIC_BASE_URL` | `https://crm.example.uz` |
| `CRON_SECRET` | tasodifiy qator (monitoring va tashqi cron uchun) |
| `TRUST_PROXY_HOPS` | `1` (nginx orqali) |
| `TZ` | `Asia/Tashkent` |

Ixtiyoriy: Eskiz SMS (`ESKIZ_*`), Telegram bot (`TELEGRAM_*`), LiveKit, Click/Payme, Meta (`META_*`), zaxira (`BACKUP_TELEGRAM_CHAT_ID`).

> `NEXT_PUBLIC_DEMO_LOGIN` ni production’da **qo‘ymang**.

## 3. Ishga tushirish

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec app prisma db push
# Faqat yangi bo‘sh bazada — platforma egasi va asosiy markaz (parol kamida 10 belgi):
docker compose -f docker-compose.prod.yml exec -e SEED_PASSWORD='KuchliParol123!' app npm run db:seed
```

## 4. HTTPS (nginx)

```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/edu-crm   # domenni almashtiring
sudo ln -s /etc/nginx/sites-available/edu-crm /etc/nginx/sites-enabled/
# /etc/nginx/nginx.conf → http { } ichiga: map $http_upgrade $connection_upgrade { default upgrade; '' close; }
sudo certbot --nginx -d crm.example.uz
sudo nginx -t && sudo systemctl reload nginx
```

## 5. Monitoring va zaxira

- **Uptime**: UptimeRobot (bepul) da `https://crm.example.uz/api/v1/health` ni 5 daqiqada tekshirishga qo‘ying — CRM yoki baza to‘xtasa SMS/Telegram keladi.
  Batafsil holat: `curl -H "x-health-key: $CRON_SECRET" https://crm.example.uz/api/v1/health`.
- **Zaxira**: har kuni soat 3 da avtomatik (`backups` hajmi). Server buzilsa ham yo‘qolmasligi uchun `BACKUP_TELEGRAM_CHAT_ID` ga
  shaxsiy chat yoki yopiq kanal ID sini yozing (bot kanalga admin qilinadi) — nusxa har kuni o‘sha yerga yuboriladi.
  Zaxira olinmasa platforma egasiga ogohlantirish keladi.
- Tiklash: `docker compose -f docker-compose.prod.yml exec -T db pg_restore -U edu_crm -d edu_crm --clean < edu_crm_YYYYMMDD_HHMM.dump`

## 6. Instagram / Facebook lidlari

CRM → **Sozlamalar → API havolalari va kalitlar**: barcha havolalar (Meta webhook, OAuth qaytish manzili, universal webhook,
sifat API) shu yerda. Facebook ilovasi (App ID/Secret), verify token, Graph versiyasi, reklama hisobi va Conversions API —
shu sahifada kiritiladi va tekshiriladi. Batafsil: **Integratsiyalar** sahifasi.

- **Instagram Direct / Messenger** (CRM → *Direct xabarlar*): Integratsiyalar → sahifa → «Direct xabarlarini yoqish»
  (yoki «Direct bilan ulash»). Facebook ilovasida `pages_messaging`, `instagram_basic`, `instagram_manage_messages`
  ruxsatlari Meta tekshiruvidan (App Review) o‘tgan bo‘lishi va Webhooks → **Instagram** obyekti `messages` maydoniga
  obuna qilingan bo‘lishi kerak (manzil — Meta webhook bilan bir xil). Javob — mijozning oxirgi xabaridan 24 soat ichida.
- **Reklama auditoriyalari** (Integratsiyalar → Custom Audiences): reklama tokeni `ads_management` ruxsatiga ega bo‘lsin;
  birinchi marta Custom Audiences shartlarini Business Manager’da qabul qiling.
- **TikTok lid formalari**: Integratsiyalar → TikTok → webhook manzili → TikTok Ads Manager → Leads Center →
  CRM integration (Custom API with Webhooks) yoki Zapier.

## 6.1. Avtomatlashtirish

CRM → **Avtomatlashtirish**: egasiga kunlik Telegram hisobot, lidlarga avtomatik qayta murojaat (SMS + operatorga vazifa),
tug‘ilgan kun tabriklari (promo kod bilan), sotuv skripti va qo‘ng‘iroqni baholash mezonlari. Telegram uchun
`TELEGRAM_BOT_TOKEN`, SMS uchun `ESKIZ_*` kerak.

## 7. Yangilash

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec app prisma db push
```

`prisma db push` ma’lumot o‘chishi mumkin bo‘lgan o‘zgarishda to‘xtaydi — bunday holatda avval zaxira oling.
