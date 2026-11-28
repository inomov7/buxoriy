import { AppGate } from "@/components/shared/app-not-connected";

/** O‘quvchining veb sahifalari (jonli dars) — mobil ilova ulanmaguncha yopiq. */
export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppGate>
      {children}
    </AppGate>
  );
}
