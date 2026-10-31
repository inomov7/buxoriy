import { systemPrisma } from "@/lib/db";
import type { StaffAccess } from "@/lib/permission-rules";

export * from "@/lib/permission-rules";

// So‘rovlar ko‘p — rol 15 soniya keshlanadi (rol o‘zgarsa invalidateAccess)
const cache = new Map<string, { at: number; access: StaffAccess }>();

export async function staffAccess(userId: string): Promise<StaffAccess> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < 15_000) return hit.access;
  const user = await systemPrisma.user.findUnique({
    where: { id: userId },
    select: { role: true, customRole: { select: { name: true, perms: true } } },
  });
  const access: StaffAccess =
    user?.customRole && (user.role === "OWNER" || user.role === "CALL_CENTER")
      ? { perms: new Set(user.customRole.perms), roleName: user.customRole.name }
      : { perms: null, roleName: null };
  cache.set(userId, { at: Date.now(), access });
  return access;
}

export function invalidateAccess(userId?: string) {
  if (userId) cache.delete(userId);
  else cache.clear();
}

/** Route ichida qo‘shimcha tekshiruv (masalan, chegirma maydoni). */
export async function hasPermission(userId: string, perm: string) {
  const a = await staffAccess(userId);
  return !a.perms || a.perms.has(perm);
}

/** To‘liq huquqli super admin (rol biriktirilmagan OWNER). */
export async function isFullOwner(userId: string, role: string) {
  return role === "OWNER" && !(await staffAccess(userId)).perms;
}
