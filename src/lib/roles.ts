import { isPermission } from "@/lib/permission-rules";

/** Rol formasi: nom, kim uchun (OWNER | CALL_CENTER), ruxsat kalitlari (faqat katalogdagilari), tavsif. */
export function parseRoleBody(body: Record<string, unknown>) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const appliesTo: "OWNER" | "CALL_CENTER" | null = body.appliesTo === "CALL_CENTER" ? "CALL_CENTER" : body.appliesTo === "OWNER" ? "OWNER" : null;
  const perms = Array.isArray(body.perms) ? [...new Set(body.perms.filter(isPermission))] : null;
  const description = typeof body.description === "string" ? body.description.trim() || null : undefined;
  return { name, appliesTo, perms, description };
}
