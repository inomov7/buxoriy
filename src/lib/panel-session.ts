import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

/**
 * Panel layoutlari uchun: sessiya yo'q yoki tugatilgan bo'lsa login sahifasiga.
 * Cookie qolgan bo'lsa (sessiya admin tomonidan tugatilgan) — avval cookie tozalanadi,
 * aks holda middleware /login'dan yana panelga qaytarib yuboradi.
 */
export async function requirePanelSession(role: "OWNER" | "TEACHER" | "CALL_CENTER") {
  const session = await getSession();
  if (!session) {
    const hasCookie = (await cookies()).has("auth-token");
    redirect(hasCookie ? "/api/v1/auth/logout?reason=session_ended" : "/login");
  }
  if (session.role !== role) redirect("/login");
  return session;
}
