import { systemPrisma } from "@/lib/db";
import { getCenterSettings } from "@/lib/center";

export const dynamic = "force-dynamic";

/** Sertifikatni ommaviy tekshirish (QR koddan ochiladi). Shaxsiy ma'lumot: faqat ism va kurs. */
export default async function VerifyPage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  // Ommaviy sahifa: QR'ni kim ochganidan qat'i nazar, sertifikat o‘z markazi bilan ko‘rsatiladi
  const cert = await systemPrisma.certificate.findUnique({
    where: { number: decodeURIComponent(number) },
    include: { student: { select: { user: { select: { firstName: true, lastName: true, centerId: true } } } } },
  });
  const { centerName } = await getCenterSettings(cert?.student.user.centerId ?? null);
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-[#f4f4f7]">
      <div className="w-full max-w-md rounded-3xl bg-white shadow-xl p-8 text-center space-y-4">
        <p className="text-sm font-semibold text-violet-600">{centerName}</p>
        {cert ? (
          <>
            <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center text-3xl">✓</div>
            <h1 className="text-2xl font-bold text-neutral-900">Sertifikat haqiqiy</h1>
            <div className="text-left rounded-2xl bg-neutral-50 p-4 space-y-2 text-sm">
              <p><span className="text-neutral-500">Egasi:</span> <b>{cert.student.user.firstName} {cert.student.user.lastName}</b></p>
              <p><span className="text-neutral-500">Kurs:</span> <b>{cert.courseName}</b></p>
              {cert.level && <p><span className="text-neutral-500">Daraja:</span> <b>{cert.level}</b></p>}
              {cert.score != null && <p><span className="text-neutral-500">Natija:</span> <b>{cert.score}%</b></p>}
              <p><span className="text-neutral-500">Sana:</span> <b>{cert.issuedAt.toLocaleDateString("ru-RU")}</b></p>
              <p><span className="text-neutral-500">Raqam:</span> <b className="font-mono">{cert.number}</b></p>
            </div>
          </>
        ) : (
          <>
            <div className="mx-auto w-16 h-16 rounded-full bg-red-100 text-red-600 flex items-center justify-center text-3xl">✕</div>
            <h1 className="text-2xl font-bold text-neutral-900">Sertifikat topilmadi</h1>
            <p className="text-sm text-neutral-500">Raqamni tekshiring yoki markaz bilan bog&apos;laning.</p>
          </>
        )}
      </div>
    </main>
  );
}
