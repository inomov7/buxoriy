import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MapPin, Phone, Clock, Send } from "lucide-react";
import { systemPrisma } from "@/lib/db";
import { hexToHslTriplet } from "@/lib/brand";
import { ApplyForm } from "@/components/public/apply-form";
import { TrialBooking } from "@/components/public/trial-booking";
import { trialSlots } from "@/lib/trial-slots";
import { telegramLeadLink } from "@/lib/telegram";

type Props = { params: Promise<{ code: string }> };

async function load(code: string) {
  const center = await systemPrisma.center.findFirst({
    where: { code: code.toUpperCase(), status: "ACTIVE" },
    select: { id: true, name: true, code: true, city: true, logoUrl: true, brandColor: true },
  });
  if (!center) return null;
  const [settings, courses] = await Promise.all([
    systemPrisma.centerSettings.findUnique({ where: { centerId: center.id } }),
    systemPrisma.course.findMany({
      where: { centerId: center.id, isActive: true },
      select: { id: true, name: true, description: true, price: true, tariffs: { where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, months: true, price: true } } },
      orderBy: { name: "asc" },
    }),
  ]);
  const slots = await trialSlots(center.id);
  const courseName = new Map(courses.map((c) => [c.id, c.name]));
  const publicSlots = slots
    .filter((s) => courseName.has(s.courseId))
    .map((s) => ({ groupId: s.groupId, group: s.group, course: courseName.get(s.courseId)!, at: s.at, free: s.free }));
  return { center, settings, courses, slots: publicSlots };
}

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load((await params).code);
  if (!data) return { title: "Markaz topilmadi" };
  const name = data.settings?.centerName || data.center.name;
  return { title: `${name} — kurslar va yozilish`, description: `${name}${data.center.city ? `, ${data.center.city}` : ""}: kurslar, narxlar va onlayn yozilish.` };
}

const som = (n: number) => `${n.toLocaleString("ru-RU")} so‘m`;

/** Markazning ochiq sahifasi: kurslar, narxlar, aloqa va "Kursga yozilish" (lead CRM'ga tushadi). */
export default async function CenterPublicPage({ params }: Props) {
  const data = await load((await params).code);
  if (!data) notFound();
  const { center, settings, courses, slots } = data;
  const tgLink = telegramLeadLink(center.code);
  const name = settings?.centerName || center.name;
  const brand = center.brandColor ? hexToHslTriplet(center.brandColor) : null;

  return (
    <div
      className="min-h-screen bg-[hsl(var(--background))] text-[hsl(var(--foreground))]"
      style={brand ? ({ "--primary": brand, "--ring": brand } as React.CSSProperties) : undefined}
    >
      <header className="bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]">
        <div className="max-w-5xl mx-auto px-4 py-10 flex items-center gap-4">
          {center.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={center.logoUrl} alt={name} className="w-16 h-16 rounded-2xl object-cover bg-white" />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-white/20 flex items-center justify-center text-2xl font-bold">{name.slice(0, 1)}</div>
          )}
          <div>
            <h1 className="text-3xl font-bold">{name}</h1>
            {center.city && <p className="opacity-90">{center.city}</p>}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-8">
        <section>
          <h2 className="text-xl font-semibold mb-4">Kurslar va narxlar</h2>
          {courses.length === 0 ? (
            <p className="text-[hsl(var(--muted-foreground))]">Kurslar tez orada qo‘shiladi.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {courses.map((c) => (
                <div key={c.id} className="rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5">
                  <h3 className="font-semibold text-lg">{c.name}</h3>
                  {c.description && <p className="text-sm text-[hsl(var(--muted-foreground))] mt-1 line-clamp-3">{c.description}</p>}
                  <p className="mt-3 font-semibold">{som(c.price)} / oy</p>
                  {c.tariffs.length > 0 && (
                    <ul className="mt-2 space-y-1 text-sm">
                      {c.tariffs.map((t) => (
                        <li key={t.id} className="flex justify-between gap-2">
                          <span className="text-[hsl(var(--muted-foreground))]">{t.name}</span>
                          <span>{som(t.price)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          <h2 className="text-xl font-semibold mt-10 mb-3">Aloqa</h2>
          <ul className="space-y-2 text-sm">
            {settings?.phone && (
              <li className="flex items-center gap-2">
                <Phone className="w-4 h-4" /> <a href={`tel:${settings.phone}`} className="hover:underline">{settings.phone}</a>
              </li>
            )}
            {settings?.address && (
              <li className="flex items-center gap-2">
                <MapPin className="w-4 h-4" /> {settings.address}
              </li>
            )}
            {settings?.workingHours && (
              <li className="flex items-center gap-2">
                <Clock className="w-4 h-4" /> {settings.workingHours}
              </li>
            )}
            {settings?.telegram && (
              <li className="flex items-center gap-2">
                <Send className="w-4 h-4" /> {settings.telegram}
              </li>
            )}
          </ul>
        </section>

        <aside className="lg:sticky lg:top-6 h-fit rounded-2xl border border-[hsl(var(--border))] bg-[hsl(var(--card))] p-5">
          <h2 className="text-lg font-semibold mb-1">Kursga yozilish</h2>
          <p className="text-sm text-[hsl(var(--muted-foreground))] mb-4">Ma’lumotlaringizni qoldiring — administrator qo‘ng‘iroq qiladi.</p>
          <ApplyForm code={center.code} courses={courses.map((c) => c.name)} />
          {tgLink && (
            <a
              href={tgLink}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 w-full h-11 rounded-xl border border-[hsl(var(--border))] text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[hsl(var(--muted))]"
            >
              <Send className="w-4 h-4" /> Telegram orqali yozilish
            </a>
          )}
          {slots.length > 0 && (
            <div className="mt-6 pt-5 border-t border-[hsl(var(--border))]">
              <h2 className="text-lg font-semibold mb-1">Bepul sinov darsi</h2>
              <p className="text-sm text-[hsl(var(--muted-foreground))] mb-4">Qulay vaqtni tanlang va darsga keling.</p>
              <TrialBooking code={center.code} slots={slots} />
            </div>
          )}
        </aside>
      </main>

      <footer className="text-center text-xs text-[hsl(var(--muted-foreground))] pb-8">Kod: {center.code} · O‘quvchilar ilovasida shu kod bilan topasiz</footer>
    </div>
  );
}
