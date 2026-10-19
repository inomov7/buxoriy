import type { Metadata } from "next";
import { getCenterSettings } from "@/lib/center";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Maxfiylik siyosati",
  description: "Mobil ilova va o'quv markazi tizimi uchun maxfiylik siyosati",
};

export default async function PrivacyPage() {
  const c = await getCenterSettings();
  const contact = [c.email && `Email: ${c.email}`, c.phone && `Telefon: ${c.phone}`, c.address && `Manzil: ${c.address}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <main className="min-h-screen bg-[hsl(var(--background))] text-[hsl(var(--foreground))]">
      <article className="max-w-3xl mx-auto px-5 py-12 space-y-6 text-[15px] leading-7">
        <header className="space-y-2">
          <p className="text-sm font-semibold text-[hsl(var(--primary))]">{c.centerName}</p>
          <h1 className="text-3xl font-bold">Maxfiylik siyosati</h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            Oxirgi yangilanish: {c.updatedAt.toLocaleDateString("ru-RU")}
          </p>
        </header>

        <Section title="1. Kimlar uchun">
          Ushbu siyosat {c.centerName} o&apos;quv markazining mobil ilovasi (o&apos;quvchilar uchun) va boshqaruv
          tizimiga (CRM) tegishli. Ilova markazda o&apos;qiyotgan o&apos;quvchilar uchun mo&apos;ljallangan; hisoblarni
          markaz administratori yaratadi.
        </Section>

        <Section title="2. Qanday ma'lumotlar yig'iladi">
          <ul className="list-disc pl-5 space-y-1">
            <li>Ism, familiya va telefon raqam — hisobga kirish va siz bilan bog&apos;lanish uchun.</li>
            <li>O&apos;quv ma&apos;lumotlari: guruh, dars jadvali, davomat, baholar, test natijalari, abonement va to&apos;lovlar tarixi.</li>
            <li>Guruh chatidagi xabarlar, ovozli xabarlar va rasmlar — siz yuborgan kontent.</li>
            <li>Push bildirishnoma tokeni — dars, baho va e&apos;lonlar haqida xabar berish uchun.</li>
            <li>Jonli darsda kamera va mikrofon faqat siz yoqqaningizda ishlatiladi; dars yozib olinmaydi.</li>
          </ul>
          Biz joylashuv, kontaktlar ro&apos;yxati yoki reklama identifikatorlarini yig&apos;maymiz va ma&apos;lumotlaringizni
          reklama maqsadida ishlatmaymiz.
        </Section>

        <Section title="3. Ma'lumotlar qanday ishlatiladi">
          Faqat o&apos;quv jarayonini tashkil etish uchun: darslar, natijalarni ko&apos;rsatish, ustoz bilan muloqot, to&apos;lov
          va abonementni hisobga olish, muhim bildirishnomalarni yuborish.
        </Section>

        <Section title="4. Uchinchi tomonlar">
          Ma&apos;lumotlar sotilmaydi. Xizmat ko&apos;rsatish uchun quyidagi provayderlardan foydalaniladi: jonli video
          darslar (LiveKit), push bildirishnomalar (Google Firebase Cloud Messaging), SMS xabarlar (Eskiz.uz). Ular
          ma&apos;lumotlarni faqat shu xizmatni ko&apos;rsatish uchun oladi.
        </Section>

        <Section title="5. Xavfsizlik">
          Parollar shifrlangan (bcrypt) holda saqlanadi, ma&apos;lumotlar himoyalangan ulanish orqali uzatiladi. Dars
          materiallarini himoya qilish uchun ilovada ekranni video yozib olish cheklangan.
        </Section>

        <Section title="6. Hisobni va ma'lumotlarni o'chirish">
          Hisobingizni istalgan vaqtda o&apos;chirishingiz mumkin: ilovada <b>Profil → Sozlamalar → Hisobni o&apos;chirish</b>{" "}
          yoki{" "}
          <a href="/delete-account" className="text-[hsl(var(--primary))] underline">
            ushbu sahifa
          </a>{" "}
          orqali. O&apos;chirilganda ism, telefon raqam, rasm, qurilma tokenlari va bildirishnomalar o&apos;chiriladi. To&apos;lovlar
          va davomat yozuvlari buxgalteriya hisobi uchun shaxsga bog&apos;lanmagan (anonim) holda saqlanadi.
        </Section>

        <Section title="7. Bolalar">
          Voyaga yetmagan o&apos;quvchilar hisobi ota-ona yoki vasiyning roziligi bilan markaz tomonidan yaratiladi.
        </Section>

        <Section title="8. Aloqa">
          Savollar va ma&apos;lumotlarga oid so&apos;rovlar uchun: {contact || "o'quv markazi administratsiyasi"}.
        </Section>
      </article>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-bold">{title}</h2>
      <div className="text-[hsl(var(--muted-foreground))] space-y-2">{children}</div>
    </section>
  );
}
