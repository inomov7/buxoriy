import type { SystemRole, User } from "@prisma/client";
import { systemPrisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth";

export interface CenterChoice {
  id: string;
  name: string;
  code: string;
  city: string;
  logoUrl?: string | null;
  brandColor?: string | null;
}

export type LoginLookup =
  | { kind: "ok"; user: User; center: CenterChoice | null }
  | { kind: "choose"; centers: CenterChoice[] }
  | { kind: "invalid" }
  | { kind: "blocked" }
  | { kind: "suspended" };

/**
 * Bitta telefon raqami turli markazlarda alohida hisob bo‘lishi mumkin.
 * Paroli mos keladigan faol hisoblar topiladi; bir nechta markaz chiqsa — foydalanuvchi tanlaydi.
 * Login paytida hali token yo‘q, shuning uchun qidiruv barcha markazlar bo‘ylab (systemPrisma).
 */
export async function lookupLogin(opts: {
  phones: string[];
  password: string;
  roles: SystemRole[];
  centerId?: string | null;
}): Promise<LoginLookup> {
  const candidates = await systemPrisma.user.findMany({
    where: { phone: { in: [...new Set(opts.phones.filter(Boolean))] }, role: { in: opts.roles } },
    orderBy: { createdAt: "asc" },
  });
  const matched: User[] = [];
  for (const u of candidates) {
    if (await verifyPassword(opts.password, u.password)) matched.push(u);
  }
  if (matched.length === 0) return { kind: "invalid" };

  const active = matched.filter((u) => u.isActive);
  if (active.length === 0) return { kind: "blocked" };

  const centerIds = [...new Set(active.map((u) => u.centerId).filter((id): id is string => Boolean(id)))];
  const centers = await systemPrisma.center.findMany({ where: { id: { in: centerIds } } });
  const byId = new Map(centers.map((c) => [c.id, c]));
  // Platforma egasi (CREATOR) hech qaysi markazga tegishli emas
  const usable = active.filter((u) => !u.centerId || byId.get(u.centerId)?.status === "ACTIVE");
  if (usable.length === 0) return { kind: "suspended" };

  const choice = (u: User): CenterChoice | null => {
    const c = u.centerId ? byId.get(u.centerId) : null;
    return c ? { id: c.id, name: c.name, code: c.code, city: c.city, logoUrl: c.logoUrl, brandColor: c.brandColor } : null;
  };

  if (opts.centerId) {
    const picked = usable.find((u) => u.centerId === opts.centerId);
    return picked ? { kind: "ok", user: picked, center: choice(picked) } : { kind: "invalid" };
  }
  if (usable.length === 1) return { kind: "ok", user: usable[0], center: choice(usable[0]) };
  return {
    kind: "choose",
    centers: usable.map(choice).filter((c): c is CenterChoice => Boolean(c)),
  };
}

export const LOGIN_MESSAGES = {
  invalid: "Telefon raqami yoki parol noto'g'ri",
  blocked: "Sizning hisobingiz bloklangan. Administrator bilan bog'laning.",
  suspended: "O‘quv markazingiz faoliyati vaqtincha to‘xtatilgan. Markaz rahbariga murojaat qiling.",
};
