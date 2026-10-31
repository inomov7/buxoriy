import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionRaw, requestTarget } from "@/lib/auth";
import { pageAllowed, staffAccess } from "@/lib/permissions";
import { getCenterSettings } from "@/lib/center";
import { systemPrisma } from "@/lib/db";
import { currentCenterId } from "@/lib/tenant";
import { hexToHslTriplet } from "@/lib/brand";

/**
 * Panel layoutlari uchun: sessiya yo'q yoki tugatilgan bo'lsa login sahifasiga.
 * Cookie qolgan bo'lsa (sessiya admin tomonidan tugatilgan) — avval cookie tozalanadi,
 * aks holda middleware /login'dan yana panelga qaytarib yuboradi.
 */
export async function requirePanelSession(role: "CREATOR" | "OWNER" | "TEACHER" | "CALL_CENTER") {
  const session = await getSessionRaw();
  if (!session) {
    const hasCookie = (await cookies()).has("auth-token");
    redirect(hasCookie ? "/api/v1/auth/logout?reason=session_ended" : "/login");
  }
  if (session.role !== role) redirect("/login");
  // Rolida ruxsat bo‘lmagan sahifa — panel bosh sahifasiga
  if (role === "OWNER" || role === "CALL_CENTER") {
    const target = await requestTarget();
    const home = role === "OWNER" ? "/owner" : "/call-center";
    if (target && target.path !== home && !pageAllowed(await staffAccess(session.userId), target.path)) {
      redirect(`${home}?denied=1`);
    }
  }
  return session;
}

export interface PanelBrand {
  name: string;
  logoUrl: string | null;
  /** CSS `--primary` qiymati ("253 83% 65%") — markaz rangi bo‘lmasa null */
  primary: string | null;
}

/** Panel sarlavhasi va rangi: joriy sessiyaning markazi (logotip, nom, brend rangi). */
export async function panelBrand(): Promise<PanelBrand> {
  try {
    const centerId = await currentCenterId();
    const [settings, center] = await Promise.all([
      getCenterSettings(),
      centerId ? systemPrisma.center.findUnique({ where: { id: centerId }, select: { logoUrl: true, brandColor: true } }) : null,
    ]);
    return {
      name: settings.centerName,
      logoUrl: center?.logoUrl ?? null,
      primary: center?.brandColor ? hexToHslTriplet(center.brandColor) : null,
    };
  } catch {
    return { name: "O‘quv markazi", logoUrl: null, primary: null };
  }
}
